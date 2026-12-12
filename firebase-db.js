// firebase-db.js — เชื่อม Firebase Auth + Firestore เข้ากับ index.html
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import { getAuth, onAuthStateChanged, signInWithEmailAndPassword, signInAnonymously, signOut }
  from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import { getFirestore, collection, doc, setDoc, deleteDoc, onSnapshot, writeBatch, getDoc }
  from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

// ===== วาง firebaseConfig จาก Firebase Console ตรงนี้ =====
// (Project settings > Your apps > Web app > Config)
// ค่านี้ไม่ใช่ความลับ ความปลอดภัยอยู่ที่ firestore.rules + Authentication
const firebaseConfig = {
  apiKey: "AIzaSyDckAEOFaMAq8Uz2RAlFT3fZFDWRHKFyEI",
  authDomain: "hospital-expiry-tracker.firebaseapp.com",
  projectId: "hospital-expiry-tracker",
  storageBucket: "hospital-expiry-tracker.firebasestorage.app",
  messagingSenderId: "28230368829",
  appId: "1:28230368829:web:d64dcb7426db3c5d82b454",
  measurementId: "G-XJMPJE91K2"
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
const COLLECTION = "inventory";

// ===== สวิตช์เปิด/ปิดระบบล็อกอิน =====
// true  = ต้องล็อกอินด้วยอีเมล/รหัสผ่าน (ต้องเปิด Email/Password ใน Firebase และเพิ่มผู้ใช้)
// false = ไม่ต้องล็อกอิน ใครมีลิงก์ก็ใช้ได้ (ต้องเปิด Anonymous ใน Firebase)
const REQUIRE_LOGIN = false;

// ----- ตรวจและทำความสะอาดข้อมูลก่อนเขียนลง Firestore -----
const isoOk = (s) => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s);
function normalize(x) {
  if (!x || typeof x !== "object" || !x.name || !isoOk(x.expDate)) return null;
  const code = String(x.code || "");
  const q = Number(x.quantity);
  return {
    id: String(x.id || Date.now() + Math.random().toString(36).slice(2, 6)).replace(/\//g, "_"),
    code,
    name: String(x.name),
    category: String(x.category || window.detectCategoryFromCode(code) || "ไม่ระบุ"),
    uom: String(x.uom || ""),
    batch: String(x.batch || "-"),
    quantity: Number.isFinite(q) && q >= 0 ? q : 1,
    location: String(x.location || ""),
    mfgDate: isoOk(x.mfgDate) ? x.mfgDate : "",
    expDate: x.expDate,
    notes: String(x.notes || ""),
  };
}

async function writeMany(items) {
  for (let i = 0; i < items.length; i += 400) {
    const batch = writeBatch(db);
    items.slice(i, i + 400).forEach((it) => batch.set(doc(db, COLLECTION, it.id), it));
    await batch.commit();
  }
  return items.length;
}

// ----- หมวดหมู่เริ่มต้น (สร้างให้ครั้งเดียวตอนยังไม่มีหมวดหมู่) -----
const DEFAULT_CATEGORIES = [
  { id: "cat_eye", name: "ยาตา / ยาหยอด / ยาป้าย", color: "sky", order: 10, prefixes: ["MD", "MG", "MO", "MP"] },
  { id: "cat_inj", name: "ยาฉีด (Inj)", color: "rose", order: 20, prefixes: ["MI"] },
  { id: "cat_oral", name: "ยารับประทาน (Tablets)", color: "amber", order: 30, prefixes: ["MT"] },
  { id: "cat_liquid", name: "ยาน้ำ / สารเคมี / น้ำยา", color: "teal", order: 40, prefixes: ["ML", "MN", "MX"] },
  { id: "cat_sterile", name: "เครื่องมือ Sterile & เวชภัณฑ์", color: "violet", order: 50, prefixes: ["MS"] },
];
function cleanCat(c) {
  return {
    id: String(c.id),
    name: String(c.name).trim().slice(0, 60),
    color: String(c.color || "slate"),
    order: Number.isFinite(Number(c.order)) ? Number(c.order) : 0,
    prefixes: Array.isArray(c.prefixes) ? c.prefixes.map((p) => String(p).toUpperCase()) : [],
  };
}
let seeding = false;
async function seedCategoriesIfNeeded() {
  if (seeding) return;
  seeding = true;
  try {
    const meta = await getDoc(doc(db, "settings", "app"));
    if (meta.exists()) return; // เคยสร้างแล้ว (ถ้าผู้ใช้ลบหมด ก็ไม่สร้างซ้ำ)
    const b = writeBatch(db);
    DEFAULT_CATEGORIES.forEach((c) => b.set(doc(db, "categories", c.id), c));
    b.set(doc(db, "settings", "app"), { categoriesSeeded: true });
    await b.commit();
  } catch (e) { console.error("seed categories failed", e); }
  finally { seeding = false; }
}

// API ที่ index.html เรียกใช้
window.FB = {
  saveItem: (item) => setDoc(doc(db, COLLECTION, item.id), normalize(item)),
  removeItem: (id) => deleteDoc(doc(db, COLLECTION, id)),
  // ----- หมวดหมู่ -----
  saveCategory: (cat) => setDoc(doc(db, "categories", cat.id), cleanCat(cat)),
  saveCategories: async (list) => {
    const b = writeBatch(db);
    list.forEach((c) => b.set(doc(db, "categories", c.id), cleanCat(c)));
    await b.commit();
  },
  renameCategory: async (cat, newName, itemIds) => {
    const ids = itemIds.slice();
    let first = true;
    do {
      const b = writeBatch(db);
      if (first) { b.set(doc(db, "categories", cat.id), cleanCat({ ...cat, name: newName })); first = false; }
      ids.splice(0, 400).forEach((id) => b.update(doc(db, COLLECTION, id), { category: newName }));
      await b.commit();
    } while (ids.length);
  },
  deleteCategory: async (catId, itemIds, fallbackName) => {
    const ids = itemIds.slice();
    while (ids.length) {
      const b = writeBatch(db);
      ids.splice(0, 400).forEach((id) => b.update(doc(db, COLLECTION, id), { category: fallbackName }));
      await b.commit();
    }
    await deleteDoc(doc(db, "categories", catId));
  },
  importItems: async (arr) => {
    const items = (Array.isArray(arr) ? arr : []).map(normalize).filter(Boolean);
    if (!items.length) throw new Error("ไม่พบรายการที่ใช้ได้ในไฟล์");
    return writeMany(items);
  },
};

// ----- ย้ายข้อมูลเดิมจาก localStorage ขึ้น Firebase อัตโนมัติ -----
const LOCAL_KEY = "hospital_sterile_med_inventory_v2";
const SAMPLE_BATCHES = ["LOT-2026-A1", "GLV-99081", "NSS-8834"]; // ข้อมูลตัวอย่างของเวอร์ชันเก่า ไม่ย้าย
async function migrateLocalData() {
  let raw, arr;
  try { raw = localStorage.getItem(LOCAL_KEY); arr = raw ? JSON.parse(raw) : null; } catch { return; }
  if (!Array.isArray(arr)) return;
  const items = arr
    .filter((x) => !(["1", "2", "3"].includes(String(x.id)) && SAMPLE_BATCHES.includes(x.batch)))
    .map(normalize).filter(Boolean);
  try {
    if (items.length) await writeMany(items);
    localStorage.setItem(LOCAL_KEY + "_backup", raw); // เก็บสำรองไว้ในเบราว์เซอร์
    localStorage.removeItem(LOCAL_KEY);
    if (items.length) showToast(`ย้ายข้อมูลเดิม ${items.length} รายการขึ้น Firebase เรียบร้อย`);
  } catch (e) {
    console.error("migrate failed", e);
    showToast("ย้ายข้อมูลเดิมไม่สำเร็จ (ข้อมูลในเครื่องยังอยู่ จะลองใหม่รอบหน้า)", "error");
  }
}

// ----- Login overlay (สร้างผ่าน JS ไม่ต้องแก้ HTML) -----
const overlay = document.createElement("div");
overlay.className = "hidden fixed inset-0 z-[60] bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4";
overlay.innerHTML = `
  <form id="fbLoginForm" class="bg-white rounded-2xl shadow-2xl w-full max-w-sm p-6 space-y-4">
    <div class="text-center">
      <h2 class="text-lg font-bold text-slate-800">เข้าสู่ระบบ</h2>
      <p class="text-xs text-slate-500">Hospital Expiry Tracker</p>
    </div>
    <input id="fbEmail" type="email" required placeholder="อีเมล" class="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm">
    <input id="fbPass" type="password" required placeholder="รหัสผ่าน" class="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm">
    <p id="fbLoginError" class="text-xs text-rose-600 hidden"></p>
    <button type="submit" class="w-full py-2.5 bg-hospital-600 hover:bg-hospital-700 text-white text-sm font-semibold rounded-xl">เข้าสู่ระบบ</button>
  </form>`;
document.body.appendChild(overlay);

overlay.querySelector("#fbLoginForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const err = overlay.querySelector("#fbLoginError");
  err.classList.add("hidden");
  try {
    await signInWithEmailAndPassword(auth, overlay.querySelector("#fbEmail").value, overlay.querySelector("#fbPass").value);
  } catch (ex) {
    err.textContent = "อีเมลหรือรหัสผ่านไม่ถูกต้อง";
    err.classList.remove("hidden");
  }
});

// ปุ่มออกจากระบบ ใส่ในแถบบน
const logoutBtn = document.createElement("button");
logoutBtn.className = "px-3 py-2 rounded-xl text-sm text-slate-600 bg-slate-100 hover:bg-slate-200 transition";
logoutBtn.innerHTML = '<i class="fa-solid fa-right-from-bracket"></i><span class="hidden sm:inline ml-1">ออกจากระบบ</span>';
logoutBtn.title = "ออกจากระบบ";
logoutBtn.onclick = () => signOut(auth);
document.getElementById("headerActions").appendChild(logoutBtn);

// ----- Auth state + realtime sync -----
let unsubscribe = null;
let unsubCategories = null;
onAuthStateChanged(auth, (user) => {
  if (user && REQUIRE_LOGIN && user.isAnonymous) { signOut(auth); return; } // โหมดบังคับล็อกอิน ไม่รับผู้ใช้นิรนาม
  if (user) {
    overlay.classList.add("hidden");
    logoutBtn.classList.toggle("hidden", !REQUIRE_LOGIN);
    migrateLocalData();
    if (!unsubCategories) {
      unsubCategories = onSnapshot(
        collection(db, "categories"),
        (snap) => {
          const ready = !snap.metadata.fromCache || !snap.empty;
          window.setCategories(snap.docs.map((d) => ({ ...d.data(), id: d.id })), ready);
          if (snap.empty && !snap.metadata.fromCache) seedCategoriesIfNeeded();
        },
        (err) => { console.error(err); showToast("โหลดหมวดหมู่ไม่สำเร็จ: " + err.message, "error"); }
      );
    }
    if (!unsubscribe) {
      unsubscribe = onSnapshot(
        collection(db, COLLECTION),
        (snap) => window.setInventory(snap.docs.map((d) => ({ ...d.data(), id: d.id }))),
        (err) => { console.error(err); showToast("โหลดข้อมูลไม่สำเร็จ: " + err.message, "error"); }
      );
    }
  } else {
    if (unsubscribe) { unsubscribe(); unsubscribe = null; }
    if (unsubCategories) { unsubCategories(); unsubCategories = null; }
    window.setInventory([]);
    logoutBtn.classList.add("hidden");
    if (REQUIRE_LOGIN) {
      overlay.classList.remove("hidden");
    } else {
      signInAnonymously(auth).catch((e) => {
        console.error(e);
        showToast("เข้าใช้งานไม่สำเร็จ: เปิด Anonymous ใน Firebase Authentication หรือยัง?", "error");
      });
    }
  }
});
