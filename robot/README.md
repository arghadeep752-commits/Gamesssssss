# AI robot (ESP32)

Ek chhota robot jo aapki baat sunta hai, Gemini AI se jawab leta hai aur bol kar batata hai. Uski screen par aankhein blink karti hain, sunte waqt badi hoti hain aur bolte waqt munh chalta hai.

**Abhi tak kya test hua:** poora software ESP32 ke emulator mein chala kar test hua hai: baat-cheet, internet tootna, galat key, button, setup page aur update. Asli mic, speaker, screen aur WiFi radio emulator mein nahi hote, isliye unka pehla test aapke robot par hi hoga.

## 1. Parts

| Part | Kaam |
| --- | --- |
| ESP32 DevKit, 30-pin (ESP32-WROOM-32) | Dimaag aur WiFi |
| INMP441 mic | Kaan |
| MAX98357A amplifier + 4 ohm 3W speaker | Awaaz |
| OLED 0.96", 128x64, SSD1306, 4-pin I2C | Chehra |
| 18650 charging board (5V output, Type-C) + 18650 battery + chhota switch | Battery aur charging |
| Breadboard, jumper wires, USB **data** cable | Jodna aur code daalna |

Sirf phone hai, laptop nahi? To **CH340** USB chip wala ESP32 lo aur saath mein OTG adapter. Wajah step 3 mein hai.

## 2. Wiring

USB aur battery dono nikaal kar jodo. Har wire board par **likhe naam** se milao, jagah se nahi. ESP32 ka `3V3` breadboard ki red line mein aur `GND` blue line mein lagao.

| Part | Pin | Kahan |
| --- | --- | --- |
| OLED | VCC / GND | red / blue |
| | SCL | D22 |
| | SDA | D21 |
| Mic | VDD / GND | red / blue |
| | L/R | blue |
| | SCK | D32 |
| | WS | D33 |
| | SD | D25 |
| Amplifier | VIN | ESP32 ka **VIN** (5V), red line nahi |
| | GND | blue |
| | BCLK | D26 |
| | LRC | D27 |
| | DIN | D14 |
| | GAIN, SD | khaali |
| Speaker | 2 wire | amplifier ke + aur − |
| Battery board | 5V | switch se hokar ESP32 ka VIN |
| | GND | blue |

- Mic aur amplifier ki pins **solder** karni zaroori hain. Sirf phasane se awaaz nahi aati ya kharr-kharr aati hai.
- Speaker ka koi wire GND mein mat lagana.
- Battery ka + aur − ulta mat lagana.

## 3. Software daalna (sirf pehli baar USB se)

File: `robot-firmware.bin`. **Pehle battery nikaal do**, phir USB lagao.

### Laptop se, ya phone se agar board CH340 wala hai

1. Chrome mein <https://espressif.github.io/esptool-js/> kholo. Yeh ESP32 banane wali company Espressif ka page hai.
2. **Sirf phone par:** `WebUSB (CH340)` par tick karo. Laptop par tick mat karo.
3. Baudrate `115200` chuno. Yeh dheema hai par sabse bharosemand.
4. `Connect` dabao aur list mein se USB device chuno. `Connecting...` par atke to ESP32 ka `BOOT` button dabaye rakho jab tak jud na jaye.
5. `Flash Address` mein `0x1000` likha hoga. Use badal kar **`0x0`** karo. Yeh sabse zaroori step hai.
6. File mein `robot-firmware.bin` chuno aur `Program` dabao.
7. 100% hone ke baad USB nikaal kar dobara lagao.

### Phone se, agar board CP2102 wala hai

Upar wala page phone par CP2102 ko shayad na pehchane. Kisi ka laptop 5 minute ke liye use karo, ya Play Store ki ESP32 flasher app (jaise *ESPFlash*) try karo. App mein bhi address `0x0` hi rakhna.

## 4. Free Gemini API key

1. <https://aistudio.google.com/apikey> kholo aur Google account se login karo.
2. `Create API key` dabao aur key copy kar lo.

Yeh key password jaisi hai. Kisi ko mat bhejna aur screenshot mat daalna.

## 5. Pehli baar chalu karna

1. Robot chalu karo. Screen par WiFi ka naam (`Robot-XXXX`) aur password dikhega.
2. Phone ke WiFi mein woh naam chuno aur wahi password daalo. Phone bole "internet nahi hai" to bhi jude raho.
3. Setup page apne aap khulega. Na khule to browser mein `192.168.4.1` likho. Phir bhi na khule to mobile data band karke try karo.
4. Ghar ka WiFi chuno, password daalo, API key paste karo aur save karo.
5. Robot dobara chalu hokar namaste bolega. Bas, ab usse baat karo!

ESP32 sirf **2.4 GHz** WiFi pakadta hai. Phone hotspot use karo to hotspot settings mein 2.4 GHz chuno.

## 6. Roz ka istemaal

- Seedha bolo, koi button nahi dabana. Bolkar ruko, robot jawab dega. Jab woh bol raha ho tab woh sunta nahi hai.
- **BOOT button chhota dabao:** bolta hua robot chup ho jata hai. Robot chup ho to mic band ya chalu hota hai.
- **BOOT 3 second dabaye rakho:** setup page dobara khulta hai, WiFi, naam, awaaz ya key badalne ke liye.
- **Charging:** switch off karo, Type-C lagao aur paas raho. Phooli hui ya garam battery kabhi use mat karna.
- **Naya software:** setup page ke neeche "Robot ka software update" mein nayi `.bin` file daalo. USB ki zaroorat nahi, aur settings bani rehti hain.

## 7. Kuch gadbad ho to

| Kya dikhta hai | Kya karna hai |
| --- | --- |
| Screen kaali, par robot bolta hai | OLED ke VCC/GND/SCL/SDA dekho. Wire theek hote hi screen khud chalu ho jati hai. |
| Mic se awaaz nahi | Mic ki soldering, phir D32, D33, D25 aur L/R → GND dekho. |
| Munh chalta hai par awaaz nahi | Amplifier ki soldering, VIN par 5V, D26, D27, D14 aur speaker ke wire dekho. |
| WiFi nahi mila | Router 2.4 GHz par chalu hai? Robot router ke paas lao. |
| WiFi password galat? | BOOT 3 second dabao aur password dobara daalo. |
| API key galat hai | AI Studio se key dobara copy karo aur BOOT 3 second daba kar badlo. |
| Free limit khatam | Thodi der ruko. |
| AI server ne mana kiya | Google ne model badla hoga. Setup page → Aur settings → AI model mein naya naam daalo. |
| Robot baar-baar band-chalu hota hai | Power kam pad rahi hai. Battery charge karo, chhoti aur moti USB cable lo, setup page se awaaz kam karo. |
| Bina bole bhi sunne lagta hai | TV ya pankhe se door rakho. Mic aur speaker mein 10 cm ki doori rakho. |

## Privacy

Mic ke paas boli gayi baat Google ko jaati hai, aur free plan mein Google use apne products sudharne ke liye use kar sakta hai. Robot tabhi bhejta hai jab use koi bolta sunai de. Private baat ke waqt BOOT daba kar mic band kar do. API key aur WiFi password robot ke andar hi save rehte hain.

---

## For developers

ESP-IDF 5.5 project built with PlatformIO. `components/core` is portable C without any ESP32 dependency. `src/hal_esp32.c` has all hardware access, and `src/hal_sim.c` replaces it in the emulator. Pins are in `src/board.h`.

```sh
pio run -d robot -e robot                 # robot/.pio/build/robot/robot-firmware.bin, write at 0x0
python3 robot/test/test_core.py           # parser, WebSocket, speech detection, audio; needs gcc
pio run -d robot -e sim                   # then, with Espressif's QEMU:
QEMU=/path/to/qemu-system-xtensa python3 robot/test/sim.py
```

The tests need `numpy`, `websockets`, `espeak-ng` and `openssl`. The emulator tests run the compiled firmware against a stand-in for the Gemini Live server.
