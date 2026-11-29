/*
 * android_seccomp_sim.c - run a program under (approximately) Android's app
 * seccomp policy, to test the runtime in CI before it ever reaches a phone.
 *
 * Android's zygote installs, in every app process, a seccomp-bpf filter that
 * allows a fixed list of syscalls and answers everything else with
 * SECCOMP_RET_TRAP (SIGSYS). This tool builds the same kind of filter from a
 * list of allowed syscall numbers (ci/android_allowed_arm64.txt, the
 * intersection of the Android 8-14 app policies) and then execs the program.
 *
 * Usage: android_seccomp_sim <allowed.txt> <program> [args...]
 */
#define _GNU_SOURCE
#include <errno.h>
#include <stddef.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>
#include <sys/prctl.h>
#include <linux/audit.h>
#include <linux/filter.h>
#include <linux/seccomp.h>

int main(int argc, char **argv)
{
    if (argc < 3) {
        fprintf(stderr, "usage: %s <allowed.txt> <program> [args...]\n", argv[0]);
        return 2;
    }
    FILE *f = fopen(argv[1], "r");
    if (!f) {
        perror(argv[1]);
        return 2;
    }
    int nrs[512];
    int n = 0;
    char line[256];
    while (fgets(line, sizeof line, f)) {
        if (line[0] == '#' || line[0] == '\n')
            continue;
        char *end;
        long v = strtol(line, &end, 10);
        if (end != line && n < 512)
            nrs[n++] = (int)v;
    }
    fclose(f);
    if (n == 0 || n > 250) {
        fprintf(stderr, "unexpected allowlist size %d\n", n);
        return 2;
    }

    struct sock_filter *prog = calloc((size_t)n + 8, sizeof *prog);
    if (!prog)
        return 2;
    int k = 0;
    prog[k++] = (struct sock_filter)BPF_STMT(BPF_LD | BPF_W | BPF_ABS, offsetof(struct seccomp_data, arch));
    prog[k++] = (struct sock_filter)BPF_JUMP(BPF_JMP | BPF_JEQ | BPF_K, AUDIT_ARCH_AARCH64, 1, 0);
    prog[k++] = (struct sock_filter)BPF_STMT(BPF_RET | BPF_K, SECCOMP_RET_KILL_PROCESS);
    prog[k++] = (struct sock_filter)BPF_STMT(BPF_LD | BPF_W | BPF_ABS, offsetof(struct seccomp_data, nr));
    for (int i = 0; i < n; i++) {
        /* on match jump over the remaining compares and the TRAP to ALLOW */
        prog[k++] = (struct sock_filter)BPF_JUMP(BPF_JMP | BPF_JEQ | BPF_K, (unsigned)nrs[i], (unsigned char)(n - i), 0);
    }
    prog[k++] = (struct sock_filter)BPF_STMT(BPF_RET | BPF_K, SECCOMP_RET_TRAP);
    prog[k++] = (struct sock_filter)BPF_STMT(BPF_RET | BPF_K, SECCOMP_RET_ALLOW);

    struct sock_fprog fprog = {.len = (unsigned short)k, .filter = prog};
    if (prctl(PR_SET_NO_NEW_PRIVS, 1, 0, 0, 0) != 0) {
        perror("PR_SET_NO_NEW_PRIVS");
        return 2;
    }
    if (prctl(PR_SET_SECCOMP, SECCOMP_MODE_FILTER, &fprog) != 0) {
        perror("PR_SET_SECCOMP");
        return 2;
    }
    execv(argv[2], argv + 2);
    perror("execv");
    return 127;
}
