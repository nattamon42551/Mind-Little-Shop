document.addEventListener("DOMContentLoaded",()=>{
 if(!db)return;
 const login=document.querySelector("#loginForm");
 login?.addEventListener("submit",async e=>{
  e.preventDefault();const b=login.querySelector("button");b.disabled=true;
  try{
   const {error}=await db.auth.signInWithPassword({email:login.email.value.trim(),password:login.password.value});
   if(error){toast("เข้าสู่ระบบไม่สำเร็จ: "+error.message);return}
   const next=new URLSearchParams(location.search).get("next")||"index.html";
   location.href=/^(index|products|product|cart|checkout|profile|orders|favorites|admin)\.html(?:\?[^#]*)?$/.test(next)?next:"index.html";
  }finally{b.disabled=false}
 });
 const reg=document.querySelector("#registerForm");
 reg?.addEventListener("submit",async e=>{
  e.preventDefault();const name=reg.full_name.value.trim(),email=reg.email.value.trim(),password=reg.password.value;
  if(!name||password.length<8||password!==reg.confirm_password.value){toast("กรุณาตรวจสอบชื่อและรหัสผ่านให้ตรงกัน (อย่างน้อย 8 ตัวอักษร)");return}
  const b=reg.querySelector("button");b.disabled=true;
  try{
   const {data,error}=await db.auth.signUp({email,password,options:{data:{full_name:name}}});
   if(error){toast("สมัครสมาชิกไม่สำเร็จ: "+error.message);return}
   if(data.session)location.href="profile.html";else{toast("กรุณาตรวจสอบอีเมลเพื่อยืนยันบัญชี");setTimeout(()=>location.href="login.html",3000)}
  }finally{b.disabled=false}
 });
});
