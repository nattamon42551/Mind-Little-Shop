const orderLabels={pending:"รอรับคำสั่งซื้อ",processing:"กำลังจัดเตรียม",shipped:"จัดส่งแล้ว",completed:"สำเร็จ",cancelled:"ยกเลิก",unpaid:"ยังไม่ชำระ",pending_review:"รอตรวจสอบ",paid:"ชำระแล้ว",rejected:"ไม่ผ่านการตรวจสอบ"};
document.addEventListener("DOMContentLoaded",async()=>{
 const profileBox=document.querySelector("#profileBox"),orders=document.querySelector("#ordersList");
 if(!db){if(profileBox)profileBox.textContent="ยังไม่ได้เชื่อมต่อฐานข้อมูล";if(orders)orders.textContent="ยังไม่ได้เชื่อมต่อฐานข้อมูล";return}
 const user=await requireUser();if(!user)return;
 if(profileBox){
  const f=document.querySelector("#profileForm");const p=await profileFor(user);
  function draw(p){profileBox.innerHTML=`<p><b>อีเมล:</b> ${escapeHTML(user.email)}</p><p><b>ชื่อ:</b> ${escapeHTML(p?.full_name||"-")}</p><p><b>เบอร์โทร:</b> ${escapeHTML(p?.phone||"-")}</p><p><b>ที่อยู่:</b> ${escapeHTML(p?.address||"-")}</p>`;f.full_name.value=p?.full_name||"";f.phone.value=p?.phone||"";f.address.value=p?.address||""}
  draw(p);if(p?.role==="admin")document.querySelector("#adminLink").hidden=false;
  f.addEventListener("submit",async e=>{e.preventDefault();const b=f.querySelector("button");b.disabled=true;try{const {data,error}=await db.from("profiles").update({full_name:f.full_name.value.trim(),phone:f.phone.value.trim(),address:f.address.value.trim()}).eq("id",user.id).select().single();if(error)toast("บันทึกไม่สำเร็จ");else{draw(data);toast("บันทึกข้อมูลแล้ว")}}finally{b.disabled=false}});
 }
 if(orders){
  if(new URLSearchParams(location.search).get("success")==="1")document.querySelector("#orderSuccess").hidden=false;
  const {data,error}=await db.from("orders").select("id,created_at,total,status,payment_status,payment_method,order_items(product_name,unit_price,quantity)").eq("user_id",user.id).order("created_at",{ascending:false});
  if(error){orders.innerHTML='<p class="notice error">โหลดคำสั่งซื้อไม่สำเร็จ</p>';return}
  orders.innerHTML=(data||[]).map(o=>`<article class="order-card"><div><b>คำสั่งซื้อ #${escapeHTML(o.id.slice(0,8))}</b><p class="muted">${new Date(o.created_at).toLocaleString("th-TH")}</p></div><div><b>${money(o.total)}</b><p>${escapeHTML(orderLabels[o.status]||o.status)} · ${escapeHTML(orderLabels[o.payment_status]||o.payment_status)}</p></div><details><summary>รายละเอียดสินค้า</summary>${(o.order_items||[]).map(i=>`<div class="checkout-item"><span>${escapeHTML(i.product_name)} × ${i.quantity}</span><b>${money(i.unit_price*i.quantity)}</b></div>`).join("")}</details>${o.payment_method==="bank_transfer"&&o.status!=="cancelled"&&["unpaid","rejected"].includes(o.payment_status)?`<form class="payment-form" data-proof-order="${escapeHTML(o.id)}"><label>แนบรูปหลักฐานการโอนเงิน (JPG, PNG, WebP ไม่เกิน 5 MB)</label><input type="file" name="proof" accept="image/jpeg,image/png,image/webp" required><button class="btn btn-soft" type="submit">ส่งหลักฐานการชำระเงิน</button><p class="muted">ติดต่อร้านเพื่อขอเลขบัญชีและโอนตามยอดจริงก่อนส่งหลักฐาน</p></form>`:""}</article>`).join("")||'<p class="muted">ยังไม่มีคำสั่งซื้อ</p>';
  orders.querySelectorAll("[data-proof-order]").forEach(f=>f.addEventListener("submit",async e=>{
   e.preventDefault();const file=f.elements.proof.files[0];const ext={"image/jpeg":"jpg","image/png":"png","image/webp":"webp"}[file?.type];
   if(!file||!ext||file.size>5*1024*1024){toast("กรุณาเลือกไฟล์ JPG, PNG หรือ WebP ขนาดไม่เกิน 5 MB");return}
   const b=f.querySelector("button");b.disabled=true;const path=user.id+"/"+f.dataset.proofOrder+"/"+crypto.randomUUID()+"."+ext;
   try{
    const {error:uploadError}=await db.storage.from("payment-proofs").upload(path,file,{contentType:file.type,upsert:false});
    if(uploadError){toast("อัปโหลดไม่สำเร็จ: "+uploadError.message);return}
    const {error}=await db.rpc("submit_payment_proof",{p_order_id:f.dataset.proofOrder,p_path:path});
    if(error){toast("ส่งหลักฐานไม่สำเร็จ: "+error.message);return}
    toast("ส่งหลักฐานแล้ว รอตรวจสอบ");location.reload();
   }finally{b.disabled=false}
  }));
 }
});
