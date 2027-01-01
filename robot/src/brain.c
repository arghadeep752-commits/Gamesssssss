#include "brain.h"
#include "audio_util.h"
#include "esp_crt_bundle.h"
#include "esp_heap_caps.h"
#include "esp_log.h"
#include "esp_random.h"
#include "esp_timer.h"
#include "esp_tls.h"
#include "freertos/FreeRTOS.h"
#include "freertos/semphr.h"
#include "freertos/task.h"
#include "hal.h"
#include "live_msg.h"
#include "lwip/sockets.h"
#include "settings.h"
#include "vad.h"
#include "ws_client.h"
#include <math.h>
#include <string.h>
#include <time.h>

static const char *TAG = "brain";

#define STORE_SIZE 56000      // 3.5 s of microphone, or 2.3 s of reply; fits the free IRAM
#define PREBUFFER 7200        // start speaking once 0.3 s has arrived
#define CHUNK 1600            // 100 ms of microphone per message
#define TAIL_MS 400           // let the room go quiet before listening again
#define REPLY_TIMEOUT_MS 15000
#define IDLE_CLOSE_MS 100000  // the server hangs up after 120 s; be first
#define PATH "/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent"

// gemini-4-live has no daily request limit on the free tier, which suits a
// robot that reconnects often. The others are only tried if it disappears.
static const char *const MODELS[] = { "gemini-4-live", "gemini-live-1", "gemini-3.1-flash-live-preview" };
#define N_MODELS (sizeof MODELS / sizeof *MODELS)

// Shared between the tasks; guarded by `lock`.
static SemaphoreHandle_t lock;
static audio_store_t store;
static bool playing;          // the store holds the reply, the microphone is off
static bool audible, reply_done, muted;
static bool utt_pending;      // somebody said something that is not fully sent yet
static bool utt_open;         // ... and is still talking
static uint32_t utt_pos, utt_end, mic_from;
static volatile float level;
static volatile bool mic_dead;

// Owned by the network task.
static volatile enum { OFF, CONNECTING, READY } link_;
static volatile bool waiting;  // question sent, answer not here yet
// discard: the rest of an interrupted answer is still arriving. It stays set
// until the server says that answer has ended, however late that is.
static volatile bool discard;
static bool sending, got_audio, going_away, plain_setup;
static int64_t waiting_since, last_traffic, drained_at, retry_at, error_until;
static char error_text[48];
static volatile bool error_on;
static int model_idx;
static char handle[256];
static esp_tls_t *tls;
static ws_client_t ws;
static live_msg_t msg;
static uint8_t rx[1024];
static uint8_t tx[WS_HEADROOM + LIVE_AUDIO_MSG_SIZE(CHUNK)];
static int16_t chunk[CHUNK];

static int64_t now_ms(void) { return esp_timer_get_time() / 1000; }
#define LOCKED(code) do { xSemaphoreTake(lock, portMAX_DELAY); code; xSemaphoreGive(lock); } while (0)

static void show_error(const char *text, int ms)
{
    ESP_LOGW(TAG, "%s", text);
    strlcpy(error_text, text, sizeof error_text);
    error_until = now_ms() + ms;
    error_on = true;
}

// ---------------------------------------------------------------- microphone

static void mic_task(void *arg)
{
    static int32_t raw[2 * VAD_FRAME];
    static int16_t pcm[VAD_FRAME];
    static vad_t vad;
    static mic_filter_t filter;
    vad_init(&vad);
    for (;;) {
        hal_mic_read(raw, VAD_FRAME);
        mic_filter(&filter, raw, pcm, VAD_FRAME);
        mic_dead = !mic_filter_alive(&filter);
        xSemaphoreTake(lock, portMAX_DELAY);
        if (playing || muted) {
            vad.talking = false;
            vad.recent = 0;
            xSemaphoreGive(lock);
            continue;
        }
        store_put(&store, pcm, VAD_FRAME);
        switch (vad_process(&vad, pcm)) {
        case VAD_START:
            ESP_LOGI(TAG, "heard somebody");
            if (!utt_pending) {
                uint32_t have = store.w - mic_from;
                utt_pos = store.w - (have < VAD_PREROLL ? have : VAD_PREROLL);
                utt_pending = true;
            }
            utt_open = true;
            break;
        case VAD_END:
            utt_end = store.w - 16000 / 2; // most of the closing silence need not be sent
            utt_open = false;
            break;
        default: break;
        }
        xSemaphoreGive(lock);
    }
}

// ------------------------------------------------------------------- speaker

static void speaker_task(void *arg)
{
    static int16_t out[240];
    for (;;) {
        size_t n = 0;
        xSemaphoreTake(lock, portMAX_DELAY);
        if (playing) {
            if (!audible && (store_level(&store) >= PREBUFFER || (reply_done && store_level(&store)))) audible = true;
            if (audible) n = store_get(&store, &store.r, store.w, out, 240);
            if (n < 240 && !reply_done) audible = false; // ran dry: collect a little before going on
        }
        xSemaphoreGive(lock);
        float gain = powf(settings.volume / 100.0f, 1.5f), e = 0;
        for (size_t i = 0; i < n; i++) { e += (float)out[i] * out[i]; out[i] = out[i] * gain; }
        memset(out + n, 0, (240 - n) * 2);
        float l = n ? fminf(1, sqrtf(e / n) / 6000) : 0;
        level += (l - level) * (l > level ? 0.5f : 0.08f);
        hal_speaker_write(out, 240);
    }
}

static void stop_playing(void) // lock held
{
    playing = audible = false;
    store.w = store.r = 0;
    mic_from = 0;
    utt_pending = utt_open = false;
}

// ------------------------------------------------------------ server messages

static void on_audio(void *ctx, const int16_t *pcm, size_t n)
{
    while (n && !discard) {
        size_t k = 0;
        xSemaphoreTake(lock, portMAX_DELAY);
        if (utt_pending) discard = true; // the user went on talking; a new answer will come
        if (discard) { xSemaphoreGive(lock); return; }
        if (!playing) {
            stop_playing();
            playing = true;
            reply_done = false;
        }
        k = store.cap - store_level(&store);
        if (k > n) k = n;
        store_put(&store, pcm, k);
        xSemaphoreGive(lock);
        got_audio = true;
        waiting = false;
        pcm += k;
        n -= k;
        if (n) vTaskDelay(pdMS_TO_TICKS(20)); // full: TCP makes the server wait too
    }
}

static void on_event(void *ctx, live_event_t e, const char *arg)
{
    switch (e) {
    case LIVE_READY: link_ = READY; break;
    case LIVE_TURN_DONE:
        ESP_LOGI(TAG, "answer complete%s", discard ? " (skipped)" : "");
        discard = false;
        LOCKED(reply_done = true);
        // No sound at all? It may belong to an earlier turn, so wait a little longer.
        if (waiting && !got_audio && waiting_since > now_ms() - REPLY_TIMEOUT_MS + 8000)
            waiting_since = now_ms() - REPLY_TIMEOUT_MS + 8000;
        break;
    case LIVE_INTERRUPTED: discard = false; LOCKED(reply_done = true; if (playing) store.r = store.w); break;
    case LIVE_GO_AWAY: going_away = true; break;
    case LIVE_RESUME: strlcpy(handle, arg, sizeof handle); break;
    case LIVE_ERROR: ESP_LOGW(TAG, "server error: %s", arg); break;
    }
}

static void on_begin(void *c) { live_msg_begin(&msg); }
static void on_data(void *c, const char *d, size_t n) { live_msg_feed(&msg, d, n); }
static void on_end(void *c)
{
    if (msg.js.failed) ESP_LOGW(TAG, "could not read a message");
    live_msg_end(&msg);
    last_traffic = now_ms();
}

// ---------------------------------------------------------------- connection

static bool wait_io(bool write, int ms)
{
    if (!write && esp_tls_get_bytes_avail(tls) > 0) return true;
    int fd = -1;
    if (esp_tls_get_conn_sockfd(tls, &fd) != ESP_OK || fd < 0) return false;
    fd_set s;
    FD_ZERO(&s);
    FD_SET(fd, &s);
    struct timeval t = { ms / 1000, ms % 1000 * 1000 };
    return select(fd + 1, write ? NULL : &s, write ? &s : NULL, NULL, &t) > 0;
}

static int io_read(void *io, void *b, size_t n)
{
    ssize_t r = esp_tls_conn_read(tls, b, n);
    if (r == ESP_TLS_ERR_SSL_WANT_READ || r == ESP_TLS_ERR_SSL_WANT_WRITE) return 0;
    return r > 0 ? r : -1;
}

static bool io_write(void *io, const void *b, size_t n)
{
    int64_t end = now_ms() + 8000;
    for (const uint8_t *p = b; n;) {
        ssize_t r = esp_tls_conn_write(tls, p, n);
        if (r > 0) { p += r; n -= r; continue; }
        if (r != ESP_TLS_ERR_SSL_WANT_WRITE && r != ESP_TLS_ERR_SSL_WANT_READ) return false;
        if (now_ms() > end) return false;
        wait_io(r == ESP_TLS_ERR_SSL_WANT_WRITE, 100);
    }
    last_traffic = now_ms();
    return true;
}

static bool io_wait(void *io) { return wait_io(false, 8000); }

static bool send_json(size_t n) { return n && ws_send(&ws, WS_TEXT, tx + WS_HEADROOM, n); }
static bool send_text(const char *json)
{
    size_t n = strlen(json);
    memcpy(tx + WS_HEADROOM, json, n);
    return send_json(n);
}

static void hang_up(void)
{
    if (!tls) return;
    if (!ws.closed && link_ == READY) {
        uint8_t b[WS_HEADROOM + 2] = { [WS_HEADROOM] = 1000 >> 8, 1000 & 255 };
        ws_send(&ws, WS_CLOSE, b + WS_HEADROOM, 2);
    }
    esp_tls_conn_destroy(tls);
    tls = NULL;
    link_ = OFF;
    sending = waiting = going_away = discard = false;
    LOCKED(reply_done = true); // whatever already arrived may still be played
    hal_net_fast(false);
}

static size_t build_setup(void)
{
    char *sys = malloc(1400);
    if (!sys) return 0;
    time_t t = time(NULL) + settings.tz * 60;
    struct tm tm;
    char when[48] = "pata nahi";
    gmtime_r(&t, &tm);
    if (tm.tm_year > 125) strftime(when, sizeof when, "%A %d %B %Y, %H:%M", &tm);
    snprintf(sys, 1400,
             "Tumhara naam %s hai. Tum mez par rakha ek chhota, pyaara robot ho. Tumhara chehra ek screen hai jisme aankhein blink karti hain. "
             "User jis bhasha mein bole usi mein jawab do; Hindi ya Hinglish mein bole to aasaan, rozmarra ki Hindi mein. "
             "Jawab chhota rakho, aam taur par 1 se 3 vaakya; kahani ya samjhane ko kaha jaye to lamba bol sakte ho. "
             "Tumhara jawab awaaz mein sunaya jata hai, isliye list, emoji ya symbol mat do. "
             "Awaaz saaf na ho to dobara poochho. Jo pakka na pata ho, use pakka mat batao. "
             "Baat-cheet shuru hote waqt tareekh aur samay: %s.", settings.name, when);
    live_setup_t s = {
        .model = settings.model[0] ? settings.model : MODELS[model_idx],
        .voice = plain_setup ? "" : settings.voice, .language = plain_setup ? "" : settings.lang,
        .system_text = sys, .resume_handle = handle,
    };
    size_t n = live_build_setup((char *)tx + WS_HEADROOM, sizeof tx - WS_HEADROOM, &s);
    free(sys);
    return n;
}

// Works out what went wrong and when it makes sense to try again.
static void explain_failure(int http)
{
    const char *r = ws.close_reason;
    int64_t t = now_ms();
    bool had_handle = handle[0];
    ESP_LOGW(TAG, "connection ended: http %d, code %u, %s", http, ws.close_code, r);
    retry_at = t;
    if (strstr(r, "API key") || strstr(r, "API_KEY") || strstr(r, "Permission denied") || http == 401 || http == 403) {
        show_error("API key galat hai.\nBOOT 3 second dabao", 3600000);
        retry_at = t + 60000;
    } else if (strstr(r, "quota") || strstr(r, "RESOURCE_EXHAUSTED") || http == 429) {
        show_error("Free limit khatam.\nThodi der baad bolo", 20000);
        retry_at = t + 20000;
    } else if (ws.close_code && had_handle) {
        handle[0] = 0;      // the old conversation is gone; start a fresh one at once
    } else if (ws.close_code == 1007 && !plain_setup) {
        plain_setup = true; // perhaps this voice or language is not offered any more
    } else if (ws.close_code == 1008 && !settings.model[0] && model_idx + 1 < (int)N_MODELS) {
        model_idx++;
        plain_setup = false;
    } else if (ws.close_code == 1007 || ws.close_code == 1008) {
        show_error("AI server ne mana\nkiya. Model badlo", 20000);
        retry_at = t + 20000;
        model_idx = 0;
        plain_setup = false;
    } else {
        show_error("Internet nahi mil\nraha. Koshish jaari", 6000);
        retry_at = t + 4000;
    }
}

static bool connect_ai(void)
{
    const ai_server_t *s = hal_ai_server();
    int http = 0;
    int64_t t0 = now_ms();
    link_ = CONNECTING;
    ws_config_t wc = { io_read, io_write, esp_random, NULL, on_begin, on_data, on_end, NULL };
    ws_init(&ws, &wc);
    esp_tls_cfg_t c = { .timeout_ms = 10000, .common_name = s->name };
    if (s->ca) { c.cacert_buf = (const uint8_t *)s->ca; c.cacert_bytes = strlen(s->ca) + 1; }
    else c.crt_bundle_attach = esp_crt_bundle_attach;
    bool ok = (tls = esp_tls_init()) && esp_tls_conn_new_sync(s->host, strlen(s->host), s->port, &c, tls) == 1;
    if (ok) {
        int fd = -1, on = 1;
        esp_tls_get_conn_sockfd(tls, &fd);
        fcntl(fd, F_SETFL, fcntl(fd, F_GETFL, 0) | O_NONBLOCK);
        setsockopt(fd, IPPROTO_TCP, TCP_NODELAY, &on, sizeof on);
        hal_net_fast(true);
        char *b = malloc(2048), h[160];
        snprintf(h, sizeof h, "x-goog-api-key: %s\r\n", settings.key);
        ok = b && ws_handshake(&ws, s->name, PATH, h, b, 2048, io_wait, &http) && send_json(build_setup());
        free(b);
        int64_t end = now_ms() + 10000;
        while (ok && link_ != READY) {
            if (wait_io(false, 200) && ws_poll(&ws, rx, sizeof rx) < 0) ok = false;
            if (now_ms() > end) ok = false;
        }
    }
    if (!ok) {
        hang_up();
        link_ = OFF;
        explain_failure(http);
        return false;
    }
    error_on = false;
    ESP_LOGI(TAG, "AI ready after %d ms, free memory %u (largest %u), unused stack %u", (int)(now_ms() - t0), (unsigned)esp_get_free_heap_size(),
             (unsigned)heap_caps_get_largest_free_block(MALLOC_CAP_8BIT), (unsigned)uxTaskGetStackHighWaterMark(NULL));
    return true;
}

// ------------------------------------------------------------------ main loop

// Sends recorded speech. Returns false if the connection broke.
static bool pump_speech(bool *busy)
{
    bool start = false, end = false;
    size_t n = 0;
    xSemaphoreTake(lock, portMAX_DELAY);
    if (utt_pending) {
        start = !sending;
        uint32_t to = utt_open ? store.w : utt_end;
        int32_t have = to - utt_pos;
        if (have >= CHUNK || (!utt_open && have > 0)) n = store_get(&store, &utt_pos, to, chunk, CHUNK);
        if (!utt_open && (int32_t)(utt_end - utt_pos) <= 0) { end = true; utt_pending = false; }
    }
    xSemaphoreGive(lock);
    *busy = n == CHUNK;
    if (start) {
        sending = true;
        waiting = got_audio = false;
        if (!send_text(LIVE_ACTIVITY_START)) return false;
    }
    if (n && !send_json(live_build_audio((char *)tx + WS_HEADROOM, sizeof tx - WS_HEADROOM, chunk, n))) return false;
    if (end) {
        sending = false;
        if (!send_text(LIVE_ACTIVITY_END)) return false;
        ESP_LOGI(TAG, "question sent");
        waiting_since = now_ms();
        waiting = true;
    }
    return true;
}

static void check_reply(void)
{
    int64_t t = now_ms();
    xSemaphoreTake(lock, portMAX_DELAY);
    if (playing && store_level(&store) == 0) {
        if (!drained_at) drained_at = t;
        if (t - drained_at > (reply_done ? TAIL_MS : 8000)) stop_playing();
    } else drained_at = 0;
    xSemaphoreGive(lock);
    if (waiting && t - waiting_since > REPLY_TIMEOUT_MS) {
        waiting = false;
        if (!got_audio) { show_error("Jawab nahi aaya.\nPhir se bolo", 5000); hang_up(); }
    }
}

static void net_task(void *arg)
{
    bool greet = arg != NULL, first = true;
    int failures = 0;
    live_handlers_t lh = { on_audio, on_event, NULL };
    live_msg_init(&msg, &lh);
    for (;;) {
        check_reply();
        if (error_on && now_ms() > error_until) error_on = false;
        if (hal_net_state() != NET_UP) { hang_up(); vTaskDelay(pdMS_TO_TICKS(100)); continue; }
        if (link_ != READY) {
            bool want;
            LOCKED(want = utt_pending);
            // The AI is told the date and time when a conversation starts, so give the clock a moment.
            for (int i = 0; first && i < 30 && time(NULL) < 1700000000; i++) vTaskDelay(pdMS_TO_TICKS(100));
            if (!(want || first) || now_ms() < retry_at) { vTaskDelay(pdMS_TO_TICKS(20)); continue; }
            if (!connect_ai()) {
                // Keep what was said for a second try, then let it go.
                if (++failures > 3) { failures = 0; LOCKED(if (!playing) stop_playing()); }
                continue;
            }
            failures = 0;
            first = false;
            if (greet) {
                greet = false;
                LOCKED(utt_pending = utt_open = false);
                size_t n = live_build_text((char *)tx + WS_HEADROOM, sizeof tx - WS_HEADROOM,
                                           "Tum abhi chalu hue ho. Ek chhote se vaakya mein namaste bolo aur apna naam batao.");
                if (!send_json(n)) { hang_up(); continue; }
                waiting_since = now_ms();
                waiting = true;
                got_audio = false;
            }
        }
        bool busy, talking, speaking;
        if (!pump_speech(&busy)) { ESP_LOGW(TAG, "sending failed"); hang_up(); continue; }
        int r = wait_io(false, busy ? 0 : 20) ? ws_poll(&ws, rx, sizeof rx) : 0;
        LOCKED(talking = utt_pending; speaking = playing);
        bool idle = !talking && !speaking && !waiting;
        if (r < 0) {
            bool lost = waiting; // a question was asked and its answer will not come
            ESP_LOGI(TAG, "server closed: %u %s", ws.close_code, ws.close_reason);
            hang_up();
            if (!idle) explain_failure(0);
            if (lost && !error_on) show_error("Baat kat gayi.\nPhir se bolo", 5000);
        } else if (idle && (going_away || now_ms() - last_traffic > IDLE_CLOSE_MS)) {
            ESP_LOGI(TAG, "resting until somebody talks");
            hang_up();
        }
    }
}

// --------------------------------------------------------------------- public

void brain_button(void)
{
    xSemaphoreTake(lock, portMAX_DELAY);
    if (playing) { // be quiet, and ignore the rest of this answer
        ESP_LOGI(TAG, "told to stop talking");
        if (!reply_done) discard = true;
        store.r = store.w;
        reply_done = true;
    } else {
        muted = !muted;
        if (muted) stop_playing();
        else mic_from = store.w;
    }
    xSemaphoreGive(lock);
}

face_mode_t brain_face(float *l, const char **text)
{
    *l = level;
    *text = "";
    if (playing && (audible || level > 0.02f)) return FACE_SPEAKING;
    if (error_on) { *text = error_text; return FACE_SAD; }
    if (mic_dead) { *text = "Mic se awaaz nahi.\nMic ke wire dekho"; return FACE_SAD; }
    switch (hal_net_state()) {
    case NET_UP: break;
    case NET_BAD_PASSWORD: *text = "WiFi password galat?\nBOOT 3 second dabao"; return FACE_SAD;
    case NET_NOT_FOUND: *text = "WiFi nahi mila.\nRouter chalu karo"; return FACE_SAD;
    default: *text = "WiFi se jud raha\nhoon..."; return FACE_SAD;
    }
    if (muted) { *text = "mic band"; return FACE_MUTED; }
    if (utt_open) return FACE_LISTENING;
    if (waiting || utt_pending || link_ == CONNECTING || playing) return FACE_THINKING;
    return FACE_IDLE;
}

void brain_start(bool greet)
{
    lock = xSemaphoreCreateMutex();
    // Prefer memory that nothing else can use; make do with less if there is no other way.
    for (store.cap = STORE_SIZE; store.cap > STORE_SIZE / 3 && !store.words; store.cap -= store.words ? 0 : 4000) {
        store.words = heap_caps_malloc(store.cap, MALLOC_CAP_EXEC | MALLOC_CAP_32BIT);
        if (!store.words && store.cap <= STORE_SIZE * 2 / 3) store.words = heap_caps_malloc(store.cap, MALLOC_CAP_8BIT);
    }
    ESP_LOGI(TAG, "sound memory: %u at %p", (unsigned)store.cap, store.words);
    if (!lock || !store.words) { ESP_LOGE(TAG, "not enough memory"); abort(); }
    hal_audio_init();
    xTaskCreatePinnedToCore(speaker_task, "speaker", 4096, NULL, 12, NULL, 1);
    xTaskCreatePinnedToCore(mic_task, "mic", 4096, NULL, 11, NULL, 1);
    xTaskCreatePinnedToCore(net_task, "net", 9216, greet ? (void *)1 : NULL, 6, NULL, 0);
}
