/*
 * clock.exe: sets Windows' clock after the PC was suspended.
 *
 * Runs inside the PC, as SYSTEM, whenever the network comes up (setup/clock.xml). It asks the app for the
 * time: http://10.0.2.100/time answers only when the PC was suspended before, and then this is the one
 * clock that did not stand still. Needs no C library, so that it starts at once.
 */
typedef unsigned short u16;
typedef unsigned int u32;
typedef unsigned long long u64;
#define API __declspec(dllimport)

typedef struct { u16 v[8]; } SYSTEMTIME;
struct address { u16 family, port; u32 ip; char zero[8]; };

API void Sleep(u32);
API __declspec(noreturn) void ExitProcess(u32);
API int FileTimeToSystemTime(const u64 *, SYSTEMTIME *);
API int SetSystemTime(const SYSTEMTIME *);
API int WSAStartup(u16, void *);
API u64 socket(int, int, int);
API int connect(u64, const void *, int);
API int send(u64, const char *, int, int);
API int recv(u64, char *, int, int);
API int closesocket(u64);

/* What Windows on ARM64 expects to find in a program: a load configuration, and at least one relocation. */
void start(void);
__declspec(align(8)) const struct { u32 size, rest[79]; } _load_config_used = {320, {0}};
void (*volatile const entry)(void) = start;

static char wsa[1024];
static const char ask[] = "GET /time HTTP/1.1\r\nHost: 10.0.2.100\r\nConnection: close\r\n\r\n";

/* Milliseconds since 1970; 0 when the app has no time for us, -1 when it could not be reached. */
static long long app_time(void)
{
    struct address to = {2, 80 << 8, 10u | 2u << 16 | 100u << 24, {0}};
    char answer[512];
    int n = 0, k, i;
    u64 s = socket(2, 1, 6);
    if (s == ~0ull) return -1;
    if (connect(s, &to, sizeof to) || send(s, ask, sizeof ask - 1, 0) != sizeof ask - 1) {
        closesocket(s);
        return -1;
    }
    while (n < (int) sizeof answer && (k = recv(s, answer + n, sizeof answer - n, 0)) > 0) n += k;
    closesocket(s);
    if (n < 13) return -1;
    if (answer[9] != '2') return 0;
    for (i = 0; i + 4 <= n; i++) {
        if (answer[i] == '\r' && answer[i + 1] == '\n' && answer[i + 2] == '\r' && answer[i + 3] == '\n') {
            long long t = 0;
            for (i += 4; i < n && answer[i] >= '0' && answer[i] <= '9'; i++) t = t * 10 + (answer[i] - '0');
            return t;
        }
    }
    return 0;
}

void start(void)
{
    int i;
    WSAStartup(0x0202, wsa);
    for (i = 0; i < 20; i++) {
        long long ms = app_time();
        if (ms > 0) {
            u64 t = (u64) ms * 10000 + 116444736000000000ull;
            SYSTEMTIME st;
            ExitProcess(FileTimeToSystemTime(&t, &st) && SetSystemTime(&st) ? 0 : 1);
        }
        if (ms == 0) ExitProcess(0);
        Sleep(500);
    }
    ExitProcess(2);
}
