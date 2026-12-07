# Hospital Expiry Tracker
ระบบติดตามวันหมดอายุยาและเครื่องมือ Sterile (HTML + Tailwind + Firebase Firestore)

## ตั้งค่า Firebase
1. Firebase Console > Build > Authentication > เปิด Email/Password แล้วเพิ่มผู้ใช้
2. Build > Firestore Database > Create database
3. วางกฎจาก `firestore.rules` ในแท็บ Rules แล้ว Publish
4. ใส่ firebaseConfig ใน `firebase-db.js`

## รันในเครื่อง
ต้องรันผ่าน server (เปิดไฟล์ตรง ๆ แบบ file:// ไม่ได้ เพราะใช้ ES module)
    npx serve .

## Deploy
GitHub Pages (Settings > Pages) หรือ Firebase Hosting (`firebase deploy`)

## รายการหลัก (MASTER_ITEMS)
แก้ไขในไฟล์ `master-items.js` (รูปแบบอธิบายไว้ในไฟล์)

## ย้ายข้อมูลเดิม
เมื่อล็อกอินครั้งแรก ระบบย้ายข้อมูลจาก localStorage ของเวอร์ชันเก่าขึ้น Firestore อัตโนมัติ
(localStorage ผูกกับโดเมน ถ้าเปิดจากโดเมนอื่นจะไม่เห็นข้อมูลเดิม ให้ใช้ปุ่มนำเข้า JSON ในแอปแทน)
