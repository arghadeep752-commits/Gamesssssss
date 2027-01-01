/* Carries one connection from the Windows PC to the Verdland app.
 *
 * QEMU starts this program for every connection that Windows opens to
 * 10.0.2.100:80 and attaches the connection to stdin/stdout. The app listens on
 * a socket file in its private folder, so nothing is reachable from the phone's
 * network or from other apps.
 */
#include <errno.h>
#include <poll.h>
#include <string.h>
#include <sys/socket.h>
#include <sys/un.h>
#include <unistd.h>

static int copy(int from, int to)
{
    static char buf[65536];
    ssize_t n = read(from, buf, sizeof buf);
    if (n < 0 && errno == EINTR) return 1;
    if (n <= 0) return 0;
    for (ssize_t done = 0; done < n;) {
        ssize_t w = write(to, buf + done, n - done);
        if (w < 0 && errno == EINTR) continue;
        if (w < 0 && errno == EAGAIN) {
            struct pollfd p = { to, POLLOUT, 0 };
            poll(&p, 1, -1);
            continue;
        }
        if (w <= 0) return -1;
        done += w;
    }
    return 1;
}

int main(int argc, char **argv)
{
    struct sockaddr_un addr = { .sun_family = AF_UNIX };
    if (argc != 2 || strlen(argv[1]) >= sizeof addr.sun_path) return 2;
    strcpy(addr.sun_path, argv[1]);
    int app = socket(AF_UNIX, SOCK_STREAM, 0);
    if (app < 0 || connect(app, (struct sockaddr *)&addr, sizeof addr)) return 1;

    struct pollfd fds[2] = { { 0, POLLIN, 0 }, { app, POLLIN, 0 } };
    for (;;) {
        if (poll(fds, 2, -1) < 0) {
            if (errno == EINTR) continue;
            return 1;
        }
        if (fds[1].revents && copy(app, 1) <= 0) return 0;
        if (fds[0].revents) {
            int r = copy(0, app);
            if (r < 0) return 0;
            if (r == 0) { /* Windows has finished sending; let the answer finish */
                shutdown(app, SHUT_WR);
                fds[0].fd = -1;
            }
        }
    }
}
