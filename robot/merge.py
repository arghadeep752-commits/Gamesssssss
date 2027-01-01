# After each build: one file with everything in it, written to the ESP32 at address 0x0.
import os
Import("env")


def merge(source, target, env):
    b = env.subst("$BUILD_DIR")
    parts = {"0x1000": "bootloader.bin", "0x8000": "partitions.bin", "0xe000": "ota_data_initial.bin", "0x10000": "firmware.bin"}
    env.Execute(" ".join(['"$PYTHONEXE"', '"%s"' % os.path.join(env.PioPlatform().get_package_dir("tool-esptoolpy"), "esptool.py"),
                          "--chip esp32 merge_bin --flash_mode keep --flash_freq keep --flash_size keep",
                          '-o "%s"' % os.path.join(b, "robot-firmware.bin")] + ['%s "%s"' % (a, os.path.join(b, f)) for a, f in parts.items()]))


env.AddPostAction("$BUILD_DIR/firmware.bin", merge)
