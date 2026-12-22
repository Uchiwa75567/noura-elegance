import {useState,type FormEvent} from "react";
import {requestManagedOtp,finishManagedOtp} from "@/lib/managed-admin";
export default function AdminAccountHelp(){
 const [mode,setMode]=useState<"verify"|"reset"|null>(null);
 const [email,setEmail]=useState(""),[sent,setSent]=useState(false),[message,setMessage]=useState(""),[busy,setBusy]=useState(false);
 const input="mt-2 block w-full rounded-lg border border-[#d8c8bb] bg-white px-4 py-3 outline-none focus:border-[#895943]";
 function select(value:"verify"|"reset"){setMode(value);setSent(false);setMessage("");}
 async function submit(event:FormEvent<HTMLFormElement>){
  event.preventDefault();if(!mode||busy)return;
  const data=new FormData(event.currentTarget);setBusy(true);setMessage("");
  try{
   if(!sent){await requestManagedOtp(email,mode);setSent(true);setMessage("Si cette adresse correspond à un compte, un code vous sera envoyé.");return;}
   const pass=String(data.get("password")??"");
   if(mode==="reset"&&pass!==data.get("confirmation")){setMessage("Les mots de passe ne correspondent pas.");return;}
   await finishManagedOtp(email,String(data.get("otp")??""),mode,pass);
   setMode(null);setSent(false);setMessage(mode==="reset"?"Mot de passe modifié. Vous pouvez vous reconnecter.":"Adresse vérifiée. Vous pouvez vous connecter.");
  }catch{setMessage("Demande non confirmée. Vérifiez votre code ou réessayez plus tard.");}
  finally{setBusy(false);}
 }
 return <div className="mt-4"><div className="flex flex-wrap gap-4 text-sm text-[#895943]"><button type="button" className="underline" onClick={()=>select("reset")}>Mot de passe oublié ?</button><button type="button" className="underline" onClick={()=>select("verify")}>Vérifier mon adresse</button></div>
 {mode&&<form className="mt-4 space-y-3 rounded-lg border border-[#d8c8bb] p-4" onSubmit={submit}>
 <h2 className="font-medium">{mode==="reset"?"Réinitialiser le mot de passe":"Vérifier votre adresse"}</h2>
 <label className="block text-sm">Adresse e-mail<input className={input} type="email" required value={email} disabled={sent} onChange={e=>setEmail(e.target.value)}/></label>
 {sent&&<><label className="block text-sm">Code reçu<input className={input} name="otp" inputMode="numeric" autoComplete="one-time-code" required minLength={6} maxLength={8}/></label>{mode==="reset"&&<><label className="block text-sm">Nouveau mot de passe<input className={input} name="password" type="password" autoComplete="new-password" minLength={12} required/></label><label className="block text-sm">Confirmer<input className={input} name="confirmation" type="password" autoComplete="new-password" minLength={12} required/></label></>}</>}
 <div className="flex gap-3"><button disabled={busy} className="rounded-lg bg-[#6e4937] px-4 py-2 text-white text-sm">{busy?"Patientez…":sent?"Valider":"Envoyer le code"}</button><button type="button" disabled={busy} onClick={()=>{setMode(null);setMessage("");}} className="text-sm underline">Annuler</button></div>
 </form>}{message&&<p role="status" className="mt-3 text-sm text-[#766a61]">{message}</p>}</div>;
}
