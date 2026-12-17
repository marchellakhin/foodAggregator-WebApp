"use client";
import { FormEvent, useEffect, useState } from "react";
import Card from "@/components/ui/card";
import { apiRequest } from "@/lib/api/client";

type Package = { id:string; name:string; description:string|null; priceAmount:number; currency:string; durationDays:number; terms:string; isActive:boolean };
type Form = { name:string; description:string; priceAmount:string; currency:string; durationDays:string; terms:string };
const blank:Form = { name:"", description:"", priceAmount:"", currency:"IDR", durationDays:"", terms:"" };
export default function PromotionPackageManager(){
 const [rows,setRows]=useState<Package[]>([]);const [form,setForm]=useState<Form>(blank);const [editing,setEditing]=useState("");const [error,setError]=useState("");const [notice,setNotice]=useState("");const [busy,setBusy]=useState(false);
 async function load(){setError("");try{const d=await apiRequest<{items:Package[]}>("/api/admin/promotion-packages");setRows(d.items)}catch(e){setError(e instanceof Error?e.message:"Promotion packages could not be loaded.")}}
 useEffect(()=>{void load()},[]);
 function start(p?:Package){setEditing(p?.id??"");setForm(p?{name:p.name,description:p.description??"",priceAmount:String(p.priceAmount),currency:p.currency,durationDays:String(p.durationDays),terms:p.terms}:blank)}
 async function save(e:FormEvent){e.preventDefault();setBusy(true);setError("");setNotice("");const body={name:form.name.trim(),description:form.description.trim()||null,priceAmount:Number(form.priceAmount),currency:form.currency.trim().toUpperCase(),durationDays:Number(form.durationDays),terms:form.terms};try{await apiRequest(editing?`/api/admin/promotion-packages/${editing}`:"/api/admin/promotion-packages",{method:editing?"PATCH":"POST",body:JSON.stringify(body)});setNotice("Package saved.");start();await load()}catch(e){setError(e instanceof Error?e.message:"Package could not be saved.")}finally{setBusy(false)}}
 async function deactivate(p:Package){if(!window.confirm(`Deactivate ${p.name}?`))return;setBusy(true);setError("");try{await apiRequest(`/api/admin/promotion-packages/${p.id}/deactivate`,{method:"POST"});setNotice("Package deactivated.");await load()}catch(e){setError(e instanceof Error?e.message:"Package could not be deactivated.")}finally{setBusy(false)}}
 return <section className="space-y-5"><h1 className="text-3xl font-extrabold">Promotion packages</h1>{error&&<p role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-800">{error}<button onClick={()=>void load()} className="ml-2 underline">Retry</button></p>}{notice&&<p role="status" className="rounded-xl bg-green-50 p-3 text-sm text-green-800">{notice}</p>}
  <Card><form onSubmit={save} className="space-y-4"><h2 className="font-bold">{editing?"Edit package":"Create package"}</h2><div className="grid gap-4 sm:grid-cols-2">
   <div className="space-y-3">
    <label className="block text-sm font-semibold">Name<input required value={form.name} onChange={e=>setForm({...form,name:e.target.value})} className="mt-1 min-h-10 w-full rounded-xl border px-3"/></label>
    <label className="block text-sm font-semibold">Price<input required type="number" min="0.01" step="0.01" value={form.priceAmount} onChange={e=>setForm({...form,priceAmount:e.target.value})} className="mt-1 min-h-10 w-full rounded-xl border px-3"/></label>
    <label className="block text-sm font-semibold">Currency<input required value={form.currency} onChange={e=>setForm({...form,currency:e.target.value})} className="mt-1 min-h-10 w-full rounded-xl border px-3"/></label>
    <label className="block text-sm font-semibold">Duration (days)<input required type="number" min="1" value={form.durationDays} onChange={e=>setForm({...form,durationDays:e.target.value})} className="mt-1 min-h-10 w-full rounded-xl border px-3"/></label>
   </div>
   <div className="space-y-3">
    <label className="block text-sm font-semibold">Description<textarea value={form.description} onChange={e=>setForm({...form,description:e.target.value})} className="mt-1 min-h-28 w-full rounded-xl border p-3"/></label>
    <label className="block text-sm font-semibold">Terms<textarea required value={form.terms} onChange={e=>setForm({...form,terms:e.target.value})} className="mt-1 min-h-28 w-full rounded-xl border p-3"/></label>
   </div>
  </div><div className="flex gap-2"><button disabled={busy} className="rounded-xl bg-bite-tomato px-4 py-2 text-sm font-bold text-white">{busy?"Saving…":"Save package"}</button>{editing&&<button type="button" onClick={()=>start()} className="rounded-xl border px-4 py-2 text-sm">Cancel</button>}</div></form></Card>
  <div className="grid gap-3 md:grid-cols-2">{rows.map(p=><Card key={p.id}><div className="flex justify-between gap-3"><div><h2 className="font-bold">{p.name}</h2><p className="mt-1 text-sm">{p.currency} {p.priceAmount.toLocaleString("en-US")} · {p.durationDays} days</p></div><span className="text-xs font-semibold">{p.isActive?"Active":"Inactive"}</span></div><p className="mt-2 text-sm text-bite-muted">{p.description}</p><div className="mt-4 flex gap-3"><button disabled={!p.isActive||busy} onClick={()=>start(p)} className="text-sm font-bold text-bite-tomato">Edit</button>{p.isActive&&<button disabled={busy} onClick={()=>void deactivate(p)} className="text-sm font-bold text-bite-muted">Deactivate</button>}</div></Card>)}</div>
 </section>;
}
