function renderCart(){
 const box=document.querySelector("#cartContent");if(!box)return;
 const cart=getCart();
 if(!cart.length){box.innerHTML='<div class="empty"><div class="empty-icon">♡</div><h2>ตะกร้ายังว่างอยู่</h2><a class="btn" href="products.html">เลือกซื้อสินค้า</a></div>';return}
 box.innerHTML=`<div class="cart-list">${cart.map(x=>`<div class="cart-row"><div class="cart-photo">${photo(x)}</div><div class="cart-product"><b>${escapeHTML(x.name)}</b><span class="price">${money(x.price)}</span></div><input aria-label="จำนวน" type="number" min="1" max="99" value="${x.qty}" data-qty="${escapeHTML(x.id)}"><b>${money(x.price*x.qty)}</b><button class="remove-btn" data-remove="${escapeHTML(x.id)}">ลบ</button></div>`).join("")}</div>
 <div class="cart-total"><span>ยอดรวม</span><strong>${money(cart.reduce((s,x)=>s+x.price*x.qty,0))}</strong></div><a class="btn" href="checkout.html">ดำเนินการสั่งซื้อ</a>`;
 box.querySelectorAll("[data-qty]").forEach(i=>i.addEventListener("change",()=>{let c=getCart(),x=c.find(y=>y.id===i.dataset.qty);if(x)x.qty=Math.max(1,Math.min(99,Math.floor(Number(i.value))||1));saveCart(c);renderCart()}));
 box.querySelectorAll("[data-remove]").forEach(b=>b.addEventListener("click",()=>{saveCart(getCart().filter(x=>x.id!==b.dataset.remove));renderCart()}));
}
document.addEventListener("DOMContentLoaded",renderCart);
