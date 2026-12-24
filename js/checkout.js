document.addEventListener("DOMContentLoaded",async()=>{
 const form=document.querySelector("#checkoutForm");if(!form||!db)return;
 const user=await requireUser();if(!user)return;
 const cart=getCart();if(!cart.length){location.href="cart.html";return}
 const b=form.querySelector('button[type="submit"]');b.disabled=true;
 const {data,error}=await db.from("products").select("id,name,price,stock,is_active").in("id",cart.map(x=>x.id)).eq("is_active",true);
 if(error||cart.some(x=>!data?.find(p=>p.id===x.id&&p.stock>=x.qty))){toast("มีสินค้าที่ไม่พร้อมจำหน่าย กรุณาตรวจสอบตะกร้า");return}
 const items=cart.map(x=>({...data.find(p=>p.id===x.id),qty:x.qty}));
 document.querySelector("#checkoutItems").innerHTML=items.map(x=>`<div class="checkout-item"><span>${escapeHTML(x.name)} × ${x.qty}</span><b>${money(x.price*x.qty)}</b></div>`).join("");
 document.querySelector("#checkoutTotal").textContent=money(items.reduce((s,x)=>s+x.price*x.qty,0));
 const prof=await profileFor(user);
 if(prof){form.full_name.value=prof.full_name||"";form.phone.value=prof.phone||"";form.address.value=prof.address||""}
 const paymentHelp=document.querySelector("#paymentHelp");function help(){paymentHelp.hidden=form.payment_method.value!=="bank_transfer"}form.payment_method.addEventListener("change",help);help();b.disabled=false;
 form.addEventListener("submit",async e=>{
  e.preventDefault();b.disabled=true;b.textContent="กำลังบันทึก...";
  const payload={p_full_name:form.full_name.value.trim(),p_phone:form.phone.value.trim(),p_address:form.address.value.trim(),p_payment_method:form.payment_method.value,p_items:items.map(x=>({product_id:x.id,quantity:x.qty}))};
  try{const {error}=await db.rpc("place_order",payload);if(error){toast("สั่งซื้อไม่สำเร็จ: "+error.message);return}saveCart([]);location.href="orders.html?success=1"}finally{b.disabled=false;b.textContent="ยืนยันคำสั่งซื้อ"}
 });
});
