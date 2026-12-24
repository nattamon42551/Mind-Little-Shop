const CART_KEY = "mls_cart_v1";
const money = n => new Intl.NumberFormat("th-TH",{style:"currency",currency:"THB",minimumFractionDigits:0,maximumFractionDigits:2}).format(Number(n||0));
const escapeHTML = s => String(s ?? "").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const safeImage = s => {try{const u=new URL(s);return ["https:","http:"].includes(u.protocol)?escapeHTML(u.href):""}catch{return ""}};
function photo(p){const url=safeImage(p.image_url||p.image);return url?'<img src="'+url+'" alt="'+escapeHTML(p.name)+'" loading="lazy">':'<div class="photo-placeholder">ยังไม่มีรูปสินค้า</div>'}
function getCart(){try{const a=JSON.parse(localStorage.getItem(CART_KEY)||"[]");return Array.isArray(a)?a.filter(x=>x&&typeof x.id==="string"&&Number.isFinite(+x.price)&&Number.isInteger(+x.qty)&&+x.qty>0&&+x.qty<=99).map(x=>({...x,qty:+x.qty,price:+x.price})):[]}catch{return []}}
function saveCart(c){localStorage.setItem(CART_KEY,JSON.stringify(c));updateCartCount()}
function updateCartCount(){document.querySelectorAll("[data-cart-count]").forEach(e=>e.textContent=getCart().reduce((a,x)=>a+x.qty,0))}
function addToCart(p,qty=1){
  const cart=getCart(),found=cart.find(x=>x.id===p.id),limit=Math.min(99,Number(p.stock));
  const wanted=(found?.qty||0)+qty;
  if(!p.is_active||!Number.isInteger(qty)||qty<1||wanted>limit){toast("จำนวนสินค้าในสต็อกไม่เพียงพอ");return}
  if(found){found.qty=wanted;found.price=Number(p.price);found.name=p.name;found.image=p.image_url||""}
  else cart.push({id:p.id,name:p.name,price:Number(p.price),image:p.image_url||"",qty});
  saveCart(cart);toast("เพิ่มสินค้าลงตะกร้าแล้ว");
}
let toastTimer;
function toast(msg){let t=document.querySelector(".toast");if(!t){t=document.createElement("div");t.className="toast";t.setAttribute("role","status");document.body.append(t)}t.textContent=msg;t.classList.add("show");clearTimeout(toastTimer);toastTimer=setTimeout(()=>t.classList.remove("show"),3200)}
async function currentUser(){if(!db)return null;const {data,error}=await db.auth.getUser();return error?null:data?.user||null}
async function requireUser(next=location.pathname.split("/").pop()+location.search){const u=await currentUser();if(!u){if(db)location.href="login.html?next="+encodeURIComponent(next);return null}return u}
async function profileFor(user){const {data,error}=await db.from("profiles").select("*").eq("id",user.id).maybeSingle();if(error)console.error(error);return data}
async function renderHeader(){
  updateCartCount();
  if(!db){document.querySelector("main")?.insertAdjacentHTML("afterbegin",'<div class="notice error" role="alert">ยังไม่ได้เชื่อมต่อ Supabase — ตั้งค่า URL และ Publishable Key ในไฟล์ supabase.js ก่อนใช้งาน</div>');document.querySelectorAll('#loginForm button, #registerForm button, #checkoutForm button, #profileForm button').forEach(b=>b.disabled=true);return}
  const slot=document.querySelector("[data-account]");if(!slot)return;const user=await currentUser();
  slot.innerHTML=user?'<a href="profile.html">บัญชีของฉัน</a> <button class="link-btn" id="logoutBtn">ออกจากระบบ</button>':'<a href="login.html">เข้าสู่ระบบ</a> / <a href="register.html">สมัครสมาชิก</a>';
  document.querySelector("#logoutBtn")?.addEventListener("click",async()=>{const {error}=await db.auth.signOut();if(error)toast("ออกจากระบบไม่สำเร็จ");else location.href="index.html"});
}
function productCard(p){const id=encodeURIComponent(p.id);return `<article class="product-card"><a class="product-photo" href="product.html?id=${id}">${photo(p)}</a><button class="heart-btn" data-fav="${escapeHTML(p.id)}" aria-label="รายการโปรด" aria-pressed="false">♡</button><div class="product-info"><a href="product.html?id=${id}" class="product-name">${escapeHTML(p.name)}</a><strong class="price">${money(p.price)}</strong><span class="stock-label">${p.stock>0?"คงเหลือ "+Number(p.stock)+" ชิ้น":"สินค้าหมด"}</span><button class="btn btn-soft btn-block" data-add="${escapeHTML(p.id)}" ${p.stock<1?"disabled":""}>เพิ่มลงตะกร้า</button></div></article>`}
async function bindAddButtons(container=document){
  container.querySelectorAll("[data-add]").forEach(b=>b.addEventListener("click",async()=>{b.disabled=true;try{const {data,error}=await db.from("products").select("*").eq("id",b.dataset.add).eq("is_active",true).single();if(data)addToCart(data);else toast("ไม่สามารถโหลดสินค้าได้")}finally{b.disabled=false}}));
  const buttons=Array.from(container.querySelectorAll("[data-fav]"));if(!buttons.length)return;
  const user=await currentUser();let favorites=new Set();
  if(user){const {data,error}=await db.from("favorites").select("product_id").eq("user_id",user.id);if(data)favorites=new Set(data.map(x=>x.product_id));if(error)toast("โหลดรายการโปรดไม่สำเร็จ")}
  function draw(b){const active=favorites.has(b.dataset.fav);b.textContent=active?"♥":"♡";b.setAttribute("aria-pressed",String(active))}
  buttons.forEach(b=>{draw(b);b.addEventListener("click",async()=>{if(!user){await requireUser();return}b.disabled=true;const id=b.dataset.fav;const remove=favorites.has(id);const {error}=remove?await db.from("favorites").delete().eq("user_id",user.id).eq("product_id",id):await db.from("favorites").upsert({user_id:user.id,product_id:id});if(error)toast("บันทึกรายการโปรดไม่สำเร็จ");else{remove?favorites.delete(id):favorites.add(id);draw(b);if(remove&&container.id==="favoritesGrid"){b.closest(".product-card")?.remove();if(!container.querySelector(".product-card"))container.innerHTML='<p class="muted">ยังไม่มีรายการโปรด</p>'}}b.disabled=false})});
}
document.addEventListener("DOMContentLoaded",renderHeader);
