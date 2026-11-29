/*
 * sigsys_guard.c - safety net for syscalls blocked by Android's app seccomp filter.
 *
 * Android installs a seccomp filter in every app process (and in the processes it
 * starts) that answers non-allowlisted syscalls with SECCOMP_RET_TRAP: the kernel
 * sends SIGSYS, whose default action kills the process. The bundled glibc and the
 * AssetRipper binary are already patched at build time (patch_android_syscalls.py),
 * so this library is only a second line of defence: preloaded via LD_PRELOAD, it
 * installs a SIGSYS handler that turns a trapped syscall into an ordinary -ENOSYS
 * result (what an older kernel would return), so the caller takes its normal
 * fallback path instead of crashing. Each blocked syscall number is reported once
 * on stderr, which ends up in the app's log.
 *
 * It is freestanding (no libc at all), so it cannot fail to load because of
 * symbol versions.
 *
 * Build (AArch64):
 *   gcc -O2 -fPIC -shared -nostdlib -ffreestanding -fno-stack-protector \
 *       -fno-builtin -fno-tree-loop-distribute-patterns -Wl,-z,defs \
 *       -Wl,-soname,libsigsys_guard.so -o libsigsys_guard.so sigsys_guard.c
 */

#if !defined(__aarch64__)
#error "sigsys_guard.c is AArch64-only"
#endif

typedef unsigned long u64;

#define NR_write         64
#define NR_rt_sigaction  134
#define SIGSYS_NUM       31
#define SA_SIGINFO_FLAG  0x00000004UL
#define SA_ONSTACK_FLAG  0x08000000UL
#define SYS_SECCOMP_CODE 1
#define ENOSYS_NUM       38

struct kernel_sigaction {
    void (*handler)(int, void *, void *);
    u64 flags;
    void (*restorer)(void);
    u64 mask; /* kernel sigset_t is 64 bits on arm64 */
};

/* Kernel siginfo for SIGSYS (LP64): 3 ints + padding, then the union at offset 16. */
struct k_siginfo_sys {
    int si_signo;
    int si_errno;
    int si_code;
    int pad0;
    void *call_addr;
    int syscall_nr;
    unsigned int arch;
};

/* arch/arm64/include/uapi/asm/sigcontext.h (without the trailing __reserved area). */
struct k_sigcontext {
    u64 fault_address;
    u64 regs[31];
    u64 sp;
    u64 pc;
    u64 pstate;
};

/* arch/arm64/include/uapi/asm/ucontext.h */
struct k_ucontext {
    u64 uc_flags;
    void *uc_link;
    struct {
        void *ss_sp;
        int ss_flags;
        int pad;
        u64 ss_size;
    } uc_stack;
    unsigned char uc_sigmask[128]; /* 64-bit sigset_t + padding up to 1024 bits */
    struct k_sigcontext uc_mcontext __attribute__((aligned(16)));
};

_Static_assert(__builtin_offsetof(struct k_ucontext, uc_mcontext) == 176, "ucontext layout");
_Static_assert(__builtin_offsetof(struct k_siginfo_sys, syscall_nr) == 24, "siginfo layout");

static inline long raw_syscall3(long n, long a, long b, long c)
{
    register long x8 __asm__("x8") = n;
    register long x0 __asm__("x0") = a;
    register long x1 __asm__("x1") = b;
    register long x2 __asm__("x2") = c;
    __asm__ __volatile__("svc #0" : "+r"(x0) : "r"(x8), "r"(x1), "r"(x2) : "memory");
    return x0;
}

static inline long raw_syscall4(long n, long a, long b, long c, long d)
{
    register long x8 __asm__("x8") = n;
    register long x0 __asm__("x0") = a;
    register long x1 __asm__("x1") = b;
    register long x2 __asm__("x2") = c;
    register long x3 __asm__("x3") = d;
    __asm__ __volatile__("svc #0" : "+r"(x0) : "r"(x8), "r"(x1), "r"(x2), "r"(x3) : "memory");
    return x0;
}

static volatile u64 reported[8]; /* bitmap of syscall numbers 0..511 already logged */

static void report(int nr)
{
    static const char head[] = "[sigsys-guard] blocked syscall ";
    static const char tail[] = " -> returning ENOSYS\n";
    char buf[96];
    int len = 0;
    for (int i = 0; head[i]; i++)
        buf[len++] = head[i];
    char digits[12];
    int nd = 0;
    unsigned v = (unsigned)nr;
    do {
        digits[nd++] = (char)('0' + v % 10);
        v /= 10;
    } while (v && nd < 11);
    while (nd)
        buf[len++] = digits[--nd];
    for (int i = 0; tail[i]; i++)
        buf[len++] = tail[i];
    raw_syscall3(NR_write, 2, (long)buf, len);
}

static void on_sigsys(int sig, void *info_v, void *ctx_v)
{
    struct k_siginfo_sys *info = (struct k_siginfo_sys *)info_v;
    struct k_ucontext *uc = (struct k_ucontext *)ctx_v;
    (void)sig;
    if (info->si_code != SYS_SECCOMP_CODE)
        return; /* not from seccomp (e.g. kill -SYS): ignore */
    uc->uc_mcontext.regs[0] = (u64)(long)-ENOSYS_NUM;
    int nr = info->syscall_nr;
    if (nr >= 0 && nr < 512) {
        u64 bit = 1UL << (nr & 63);
        if (!(reported[nr >> 6] & bit)) {
            reported[nr >> 6] |= bit;
            report(nr);
        }
    }
}

__attribute__((constructor)) static void sigsys_guard_init(void)
{
    struct kernel_sigaction sa;
    sa.handler = on_sigsys;
    sa.flags = SA_SIGINFO_FLAG | SA_ONSTACK_FLAG;
    sa.restorer = 0; /* arm64 returns through the vDSO sigreturn trampoline */
    sa.mask = 0;
    raw_syscall4(NR_rt_sigaction, SIGSYS_NUM, (long)&sa, 0, 8);
}
