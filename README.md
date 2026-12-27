# Canopy OS · ESP32 Smart Cultivation Chamber + Digital Twin

ควบคุมอุณหภูมิและความชื้นด้วย C++ ชุดเดียวกันบน ESP32 และ PC ตัวจำลองใช้ Node.js/TypeScript เชื่อมกับไบนารี C++ ผ่าน stdin/stdout ส่วน Dashboard ใช้ React, TypeScript และ Tailwind CSS

## GitHub Pages

[เปิดตู้จำลองในเบราว์เซอร์](https://phermpoon4-byte.github.io/chamber-os/) ได้โดยไม่ต้องติดตั้ง Node.js หรือเชื่อมบอร์ด รุ่นนี้ใช้ WebAssembly ที่คอมไพล์จาก C++ ตัวเดียวกับ PC และใช้ฟิสิกส์ชุดเดียวกัน แต่ละแท็บมีตู้จำลองแยกกัน การรีเฟรชจะเริ่มใหม่ และเบราว์เซอร์อาจชะลอเวลาจำลองเมื่อซ่อนแท็บ

GitHub Actions ใช้ `npm ci` และ `npm run build:pages` ที่รากโปรเจกต์ จากนั้นเผยแพร่เฉพาะ `dashboard/dist` บนเส้นทาง `/chamber-os/` เมื่อ push ไปที่ `main` หรือสั่ง Run workflow หากต้องการทดสอบรุ่นนี้ในเครื่อง ให้ติดตั้ง [WASI SDK 35](https://github.com/WebAssembly/wasi-sdk/releases/tag/wasi-sdk-35) แล้วตั้ง `WASI_SDK_PATH` เป็นโฟลเดอร์ SDK ก่อน build จากนั้นรัน `npm exec -w dashboard -- vite preview --base=/chamber-os/` แล้วเปิดเส้นทาง `/chamber-os/` ที่พอร์ตที่แสดง

## รันบน PC

ใช้ Linux, macOS หรือ WSL พร้อม Node.js 22.13 ขึ้นไป, npm, GNU Make และคอมไพเลอร์ C++17 ที่เรียกด้วย g++ ได้ เริ่มจากรากโปรเจกต์

```sh
npm ci
npm run dev:all
```

เปิด http://localhost:3000 ตัวจำลองใช้ 127.0.0.1:8787 และ Vite ส่งต่อ WebSocket ที่ /ws ให้โดยอัตโนมัติ หากพอร์ตซ้ำใช้ `UI_PORT=3200 TWIN_PORT=8799 npm run dev:all` บน shell แบบ POSIX

- **Overview** ดูกราฟย้อนหลัง 1, 5 หรือ 15 นาที เลื่อนเมาส์ดูค่าแต่ละเวลา กดปุ่ม LED เพื่อเปลี่ยนเวลาที่ไฟติดและระยะเวลาเป็นนาที
- **PID tuning** เลือกลูป แก้ Setpoint และ Kp, Ki, Kd แล้วกด Apply settings เมื่อเฟิร์มแวร์ตอบกลับ กราฟและตัวชี้วัดจะอัปเดตในรอบถัดไป
- **Chaos testing** เปิดหรือปิด fault ได้พร้อมกันหลายตัว ลอง Sensor freeze นาน 2.5 วินาทีแล้วกด Clear faults จากนั้นกด Reset safety เมื่อค่ากลับมาปกติและตู้เย็นกว่า 35°C
- **Heater stuck on** ทำให้กำลังจริงยังสูงแม้สั่ง 0% กราฟจะแสดงเส้น Actual heat เพิ่มขึ้น ตู้จะตัดฉุกเฉินเมื่อวัดได้ตั้งแต่ 40°C ขึ้นไป ระยะเวลาขึ้นกับสภาพเริ่มต้น
- **Event log** แสดงการเปลี่ยนสถานะในช่วงที่เก็บข้อมูล **Export CSV** ดาวน์โหลดตัวอย่างทุก 500 ms ย้อนหลังสูงสุด 15 นาที โดยไม่ขึ้นกับช่วงกราฟที่เลือก

ก่อนเปิดรับการเชื่อมต่อ ระบบรันฟิสิกส์และเฟิร์มแวร์ล่วงหน้า 5 นาทีจำลอง จากนั้นเดินตามเวลาจริง ทุกแท็บควบคุมตู้จำลองเดียวกัน Pause มีผลกับทุกแท็บ รีเฟรชเว็บจะไม่ล้างข้อมูล รีสตาร์ตตัวจำลองเพื่อเริ่มใหม่ คำสั่งและประวัติอยู่ใน RAM ควรใช้ในเครือข่ายที่เชื่อถือได้เพราะไม่มีระบบบัญชีผู้ใช้ หน้าเว็บควบคุมตัวจำลอง ส่วนบอร์ดจริงรับ JSON ผ่าน Serial

## การตรวจสอบ

```sh
# หากไม่มี /usr/bin/chromium หรือไม่ได้ตั้ง CHROMIUM_PATH
npx playwright install chromium
npm run qa
```

คำสั่ง QA รัน test:cpp, test:sim, typecheck, build และ test:e2e ตามลำดับ Playwright เปิดระบบแยกที่พอร์ต 3100 และ 8788 ส่วน integration tests เรียกไบนารีจริงและตรวจ overshoot ของทั้งสองลูปในช่วง 30 นาทีจำลอง ทั้งยังตรวจการตัดฉุกเฉินขณะฮีตเตอร์ค้าง

## ESP32 DevKit

ติดตั้ง PlatformIO Core แล้วใช้คำสั่งต่อไปนี้เพื่อตรวจ build ทั้งสามแบบโดยไม่แฟลชบอร์ด

```sh
cd firmware
pio run -e native -e esp32dev -e esp32-dht
```

| อุปกรณ์ | GPIO / อินเทอร์เฟซ |
|---|---|
| BME280 ใน esp32dev | I²C 0x76, SDA 21, SCL 22 |
| DHT22 ใน esp32-dht | GPIO 4 อ่านทุก 2 วินาที |
| เซนเซอร์แสง | ADC 34 สเกลตัวอย่าง 0–20,000 lx ต้องสอบเทียบ |
| Heater / Fan | GPIO 25 / 26, PWM 5 kHz 8 บิต สำหรับภาคขับที่รองรับ |
| Humidifier | GPIO 27 รีเลย์แบบ active-high แบ่งเวลาคาบ 20 วินาที |
| Grow LED | GPIO 32 แบบ active-high |

นาฬิกาเริ่มที่ 12:00 เมื่อบูต ตารางเริ่มต้น 06:00–22:00 ไม่มี RTC หรือการบันทึกค่าข้ามการปิดเครื่อง Serial ใช้ 115200 baud ส่ง JSON ทีละบรรทัด เช่น

```json
{"type":"tune","loop":"temp","target":27,"kp":21,"ki":0.09,"kd":4}
{"type":"schedule","start":360,"duration":960}
{"type":"log"}
```

**ความปลอดภัย** นี่คือเฟิร์มแวร์ต้นแบบ ต้องทดสอบขา สัญญาณ รีเลย์ และภาคขับจริงก่อนใช้งาน ห้ามต่อโหลดกำลังเข้าขา ESP32 โดยตรง ใช้วงจรที่ปิดเมื่อไม่มีสัญญาณ มีฟิวส์ความร้อนและตัวตัดอุณหภูมิอิสระ ตัวควบคุมซอฟต์แวร์ตัดไฟจากรีเลย์ที่เชื่อมติดไม่ได้ พัดลมทำงานเต็มกำลังเมื่อระบบล็อกฉุกเฉิน

อ่าน [สถาปัตยกรรมและสมการ](ARCHITECTURE.md) กับ [สเปก JSON](shared/PROTOCOL.md) เพิ่มเติม โค้ดรวม ArduinoJson 7.4.2 แบบ single header ภายใต้ [MIT](firmware/include/ArduinoJson.LICENSE)

[ภาพ Dashboard บนคอมพิวเตอร์](docs/overview.png) · [ภาพบนมือถือ](docs/mobile.png)
