package app.verdland.core

/** Everything that decides how the PC is started. */
data class VmSpec(
    val ramMb: Int,
    val cores: Int,
    val width: Int,
    val height: Int,
    val network: Boolean,
    /** The phone offers its processor's own virtualisation to apps. Rare, but far faster. */
    val kvm: Boolean,
    /** Continue from a saved state instead of starting Windows. */
    val resume: Boolean = false,
)

/** Builds QEMU's command line. Paths are relative to the PC's folder, its working folder. */
object VmCommand {
    const val TPM = "run/tpm.sock"
    const val QMP = "run/qmp.sock"
    const val SCREEN = "run/screen.sock"
    const val LINK = "run/link.sock"
    const val DISK = "disk.raw"
    const val VARS = "vars.fd"
    const val STATE = "state.bin"

    fun build(program: String, link: String, dataDir: String, codeFile: String, s: VmSpec): List<String> = buildList {
        fun arg(vararg a: String) = addAll(a)
        arg(program, "-L", dataDir, "-name", "Verdland", "-nodefaults", "-no-user-config")
        // virtual RAM for translated code; it only takes real memory as it fills up
        val cache = (s.ramMb / 8).coerceIn(256, 1024)
        arg("-machine", "virt,gic-version=3,usb=off")
        if (s.kvm) arg("-accel", "kvm", "-cpu", "host") else arg("-accel", "tcg,thread=multi,tb-size=$cache", "-cpu", "cortex-a76")
        arg("-smp", "${s.cores}", "-m", "${s.ramMb}")
        arg("-drive", "if=pflash,unit=0,format=raw,readonly=on,file=$codeFile")
        arg("-drive", "if=pflash,unit=1,format=raw,file=$VARS")
        arg("-chardev", "socket,id=tpmc,path=$TPM", "-tpmdev", "emulator,id=tpm0,chardev=tpmc", "-device", "tpm-tis-device,tpmdev=tpm0")
        arg("-device", "ramfb")
        arg("-fw_cfg", "name=opt/app.verdland/width,string=${s.width}", "-fw_cfg", "name=opt/app.verdland/height,string=${s.height}")
        arg("-device", "qemu-xhci,id=usb", "-device", "usb-kbd,bus=usb.0", "-device", "usb-tablet,bus=usb.0")
        arg("-drive", "if=none,id=hd,file=$DISK,format=raw,cache=writeback,discard=unmap,detect-zeroes=unmap")
        arg("-device", "nvme,drive=hd,serial=VERDLAND,bootindex=0")
        arg("-device", "virtio-rng-pci", "-rtc", "base=localtime")
        arg("-audiodev", "none,id=snd", "-device", "intel-hda", "-device", "hda-output,audiodev=snd")
        // "restrict" cuts the PC off from every network but keeps the private line to the app
        arg("-netdev", "user,id=net,${if (s.network) "" else "restrict=on,"}guestfwd=tcp:10.0.2.100:80-cmd:$link $LINK")
        arg("-device", "virtio-net-pci,netdev=net,romfile=")
        arg("-display", "none", "-vnc", "unix:$SCREEN,audiodev=snd,lock-key-sync=off")
        arg("-serial", "none", "-monitor", "none", "-qmp", "unix:$QMP,server=on,wait=off")
        if (s.resume) arg("-incoming", "defer")
    }
}
