let requestId=0;
const styleSamples=[
 {name:"เสื้อผู้หญิง",style:"blouse",label:"เสื้อระบายสีครีม"},
 {name:"เสื้อยืด",style:"tshirt",label:"เสื้อยืดโบสีชมพู"},
 {name:"กระโปรง",style:"skirt",label:"กระโปรงพลีทสีชมพู"},
 {name:"กางเกง",style:"jeans",label:"กางเกงยีนส์ทรงตรง"},
 {name:"เสื้อคลุม",style:"cardigan",label:"เสื้อคลุมไหมพรมสีครีม"},
 {"name":"เสื้อผู้หญิง","style":"cute-01","label":"เสื้อชมพูแขนพองคอลูกไม้"},
 {"name":"เสื้อผู้หญิง","style":"cute-02","label":"เสื้อครีมแต่งโบเล็ก"},
 {"name":"เสื้อผู้หญิง","style":"cute-03","label":"เสื้อฟ้าคอบัว"},
 {"name":"เสื้อยืด","style":"cute-04","label":"เสื้อยืดสตรอว์เบอร์รี"},
 {"name":"เสื้อยืด","style":"cute-05","label":"เสื้อยืดม่วงปักหัวใจ"},
 {"name":"กระโปรง","style":"cute-06","label":"กระโปรงพลีทลายตาราง"},
 {"name":"กระโปรง","style":"cute-07","label":"กระโปรงทรงเอสีชมพู"},
 {"name":"กางเกง","style":"cute-08","label":"กางเกงเอวสูงสีเบจ"},
 {"name":"กางเกง","style":"cute-09","label":"ยีนส์สีอ่อนแต่งหัวใจ"},
 {"name":"เสื้อคลุม","style":"cute-10","label":"คาร์ดิแกนชมพูกระดุมมุก"},
 {"name":"เสื้อคลุม","style":"cute-11","label":"คาร์ดิแกนม่วงปักดอกไม้"},
 {"name":"เสื้อคลุม","style":"cute-12","label":"คาร์ดิแกนขาวขอบชมพู"}
];
function showStyleSamples(grid,message,samples=styleSamples.slice(0,4)){
 grid.innerHTML='<p class="muted sample-note">'+escapeHTML(message)+' · ภาพตัวอย่างสไตล์ (ยังไม่ใช่สินค้าจริง)</p>'+samples.map(s=>`<a class="sample-style" href="products.html?category=${encodeURIComponent(s.name)}"><div class="fashion-image fashion-${s.style}" role="img" aria-label="${escapeHTML(s.label)}"></div><p>${escapeHTML(s.label)}</p><span class="muted">ดูหมวด${escapeHTML(s.name)}</span></a>`).join("");
}
async function loadProducts(){
 const grid=document.querySelector("#productGrid");if(!grid||!db)return;
 const seq=++requestId;grid.innerHTML='<p class="muted">กำลังโหลดสินค้า...</p>';
 const term=document.querySelector("#searchInput")?.value.trim()||"";
 const cat=document.querySelector("#categoryFilter")?.value||"";
 const sort=document.querySelector("#sortSelect")?.value||"new";
 let q=db.from("products").select("*").eq("is_active",true);
 if(term)q=q.ilike("name",'%'+term+'%');
 if(cat)q=q.eq("category_id",cat);
 if(sort==="price-low"||sort==="price-high")q=q.order("price",{ascending:sort==="price-low"});
 q=q.order("created_at",{ascending:false});
 const {data,error}=await q;if(seq!==requestId)return;
 if(error){grid.innerHTML='<p class="notice error">โหลดสินค้าไม่สำเร็จ กรุณาตรวจสอบการเชื่อมต่อ</p>';return}
 grid.innerHTML=data.length?data.map(productCard).join(""):'<p class="muted">ไม่พบสินค้า</p>';await bindAddButtons(grid);
}
async function loadCategories(){
 const el=document.querySelector("#categoryFilter"),home=document.querySelector("#homeCategories");if(!el&&!home)return;
 const {data,error}=await db.from("categories").select("id,name").order("name");
 if(error){if(home)home.textContent="โหลดหมวดหมู่ไม่สำเร็จ";return}
 if(home)home.innerHTML=(data||[]).map(c=>`<a class="category-pill" href="products.html?category=${encodeURIComponent(c.id)}">${escapeHTML(c.name)}</a>`).join("")||'<p class="muted">ยังไม่มีหมวดหมู่</p>';
 if(el){(data||[]).forEach(c=>el.add(new Option(c.name,c.id)));const value=new URLSearchParams(location.search).get("category")||"";el.value=(data||[]).find(c=>c.name===value||c.id===value)?.id||"";}
}
async function loadFeatured(){const grid=document.querySelector("#featuredGrid");if(!grid)return;const {data,error}=await db.from("products").select("*").eq("is_active",true).order("created_at",{ascending:false}).limit(4);if(error||!data?.length){showStyleSamples(grid,error?"โหลดสินค้าจริงไม่สำเร็จ":"ยังไม่มีสินค้าจริงในระบบ");return}grid.innerHTML=data.map(productCard).join("");await bindAddButtons(grid)}
document.addEventListener("DOMContentLoaded",async()=>{
 if(!db){
  const featured=document.querySelector("#featuredGrid");if(featured)showStyleSamples(featured,"สไตล์แนะนำ");
  const grid=document.querySelector("#productGrid"),input=document.querySelector("#searchInput"),cat=document.querySelector("#categoryFilter"),sort=document.querySelector("#sortSelect");
  if(grid&&input&&cat){
   const params=new URLSearchParams(location.search);
   input.value=params.get("q")||"";
   [...new Set(styleSamples.map(x=>x.name))].forEach(name=>cat.add(new Option(name,name)));
   cat.value=params.get("category")||"";
   if(!cat.value)cat.value="";
   if(sort)sort.disabled=true;
   function preview(){const term=input.value.trim().toLowerCase();const samples=styleSamples.filter(s=>(!cat.value||s.name===cat.value)&&(!term||(s.name+" "+s.label).toLowerCase().includes(term)));showStyleSamples(grid,samples.length?"ตัวอย่างสไตล์แนะนำ":"ไม่พบภาพตัวอย่าง",samples)}
   input.addEventListener("input",preview);cat.addEventListener("change",preview);preview();
  }
  document.querySelectorAll("#productDetail,#favoritesGrid").forEach(e=>e.textContent="ตั้งค่า Supabase เพื่อโหลดสินค้าจริง");return
 }
 await Promise.all([loadFeatured(),loadCategories()]);
 if(document.querySelector("#productGrid")){
  document.querySelector("#searchInput").value=new URLSearchParams(location.search).get("q")||"";await loadProducts();let timer;
  document.querySelector("#searchInput").addEventListener("input",()=>{clearTimeout(timer);timer=setTimeout(loadProducts,250)});
  document.querySelector("#categoryFilter").addEventListener("change",loadProducts);
  document.querySelector("#sortSelect").addEventListener("change",loadProducts);
 }
 const detail=document.querySelector("#productDetail");
 if(detail){
  const id=new URLSearchParams(location.search).get("id");
  const {data:p,error}=await db.from("products").select("*").eq("id",id||"").eq("is_active",true).single();
  if(error||!p){detail.innerHTML='<p class="notice error">ไม่พบสินค้านี้</p>';return}
  detail.innerHTML=`<div class="detail-photo">${photo(p)}</div><div class="detail-copy"><h1>${escapeHTML(p.name)}</h1><p class="price big">${money(p.price)}</p><p>${escapeHTML(p.description||"")}</p><p>คงเหลือ ${Number(p.stock)} ชิ้น</p><label>จำนวน <input id="qty" type="number" min="1" max="${Math.max(1,Math.min(99,p.stock))}" value="1"></label><button class="btn" id="detailAdd" ${p.stock<1?"disabled":""}>เพิ่มลงตะกร้า</button> <button class="heart-btn" data-fav="${escapeHTML(p.id)}" aria-label="รายการโปรด" aria-pressed="false">♡</button></div>`;
  detail.querySelector("#detailAdd").addEventListener("click",()=>addToCart(p,Number(detail.querySelector("#qty").value)));await bindAddButtons(detail);
 }
 const favorites=document.querySelector("#favoritesGrid");
 if(favorites){const user=await requireUser();if(!user)return;const {data,error}=await db.from("favorites").select("products(*)").eq("user_id",user.id);favorites.innerHTML=error?'<p class="notice error">โหลดรายการโปรดไม่สำเร็จ</p>':(data||[]).map(x=>x.products).filter(p=>p?.is_active).map(productCard).join("")||'<p class="muted">ยังไม่มีรายการโปรด</p>';await bindAddButtons(favorites)}
});
