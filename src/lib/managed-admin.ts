import { createAuthClient } from "@neon/auth";
import { BetterAuthReactAdapter } from "@neon/auth/react/adapters";
import { managedAdminEnabled } from "@/components/LocalCheckoutForm";

const authClient=managedAdminEnabled?createAuthClient(import.meta.env.VITE_NEON_AUTH_URL,{adapter:BetterAuthReactAdapter({fetchOptions:{credentials:"include"}})}):null;
export async function managedSignIn(email:string,password:string){
 if(!authClient)return false;
 const {data,error}=await authClient.signIn.email({email,password});
 return !error&&Boolean(data?.user);
}
export async function managedSession(){
 if(!authClient)return false;
 const {data,error}=await authClient.getSession({query:{disableCookieCache:true}});
 return !error&&Boolean(data?.user&&data.user.emailVerified===true);
}
export async function managedSignOut(){if(authClient){const {error}=await authClient.signOut({});if(error)throw error;}}
export async function requestManagedOtp(email:string,mode:"verify"|"reset"){
 if(!authClient)throw Error();
 await authClient.emailOtp.sendVerificationOtp({email,type:mode==="verify"?"email-verification":"forget-password"});
}
export async function finishManagedOtp(email:string,otp:string,mode:"verify"|"reset",password:string){
 if(!authClient)throw Error();
 const response=mode==="verify"?await authClient.emailOtp.verifyEmail({email,otp}):await authClient.emailOtp.resetPassword({email,otp,password});
 if(response.error)throw response.error;
}
export async function adminFetch(url:string,init:RequestInit={}){
 if(!authClient)return fetch(url,init);
 const {data,error}=await authClient.getSession({query:{disableCookieCache:true}});
 if(error||!data?.user?.emailVerified||!data.session?.token)return new Response(null,{status:401});
 const headers=new Headers(init.headers);headers.set("Authorization","Bearer "+data.session.token);
 return fetch(url,{...init,headers,redirect:"error",cache:"no-store"});
}
