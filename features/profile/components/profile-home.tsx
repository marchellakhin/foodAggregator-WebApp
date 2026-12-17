"use client";

import Link from "next/link";
import { useState } from "react";
import { Activity, ArrowRight, Bell, Heart, MapPin, Pencil, Plus, Store, Trash2 } from "lucide-react";
import Card from "@/components/ui/card";
import LogoutButton from "@/components/layout/logout-button";
import { apiRequest } from "@/lib/api/client";
import { useEffect } from "react";

type Address = { id: string; label: string; addressLine: string; city: string; isPrimary: boolean };
type Profile = { displayName: string; email: string; initials: string; accountLabel: string; memberSince: string; phone?: string | null };

const quickLinks = [
  { href: "/profile#addresses", title: "Address book", description: "Manage saved addresses", icon: MapPin },
  { href: "/favorites", title: "Favorites", description: "Saved restaurants and menu items", icon: Heart },
  { href: "/history", title: "Activity history", description: "View your browsing activity", icon: Activity },
  { href: "/notifications", title: "Notifications", description: "Submission and promotion updates", icon: Bell },
  { href: "/umkm", title: "Business portal", description: "Manage business submissions and promotions", icon: Store },
];

const inputClass = "mt-1 min-h-10 w-full rounded-xl border border-bite-border bg-white px-3 text-sm outline-none focus:border-bite-tomato focus:ring-2 focus:ring-bite-tomato/15";

export default function ProfileHome({ profile }: { profile: Profile }) {
  const [name, setName] = useState(profile.displayName);
  const [phone, setPhone] = useState(profile.phone ?? "");
  const [editing, setEditing] = useState(false);
  const [notice, setNotice] = useState("");
  const [addresses, setAddresses] = useState<Address[]>([]);
  const [busy, setBusy] = useState(false);
  const [newLabel, setNewLabel] = useState("");
  const [newAddress, setNewAddress] = useState("");
  const [newCity, setNewCity] = useState("");

  useEffect(() => { void Promise.all([apiRequest<{items: Address[]}>("/api/profile/addresses"), apiRequest<{fullName:string|null;phone:string|null}>("/api/profile")]).then(([addressData, userProfile]) => { setAddresses(addressData.items); if (userProfile.fullName) setName(userProfile.fullName); setPhone(userProfile.phone ?? ""); }).catch(error => setNotice(error.message)); }, []);
  const addAddress = async () => {
    if (!newLabel.trim() || !newAddress.trim() || !newCity.trim()) { setNotice("Enter a label, address, and city."); return; }
    setBusy(true); try { const created = await apiRequest<Address>("/api/profile/addresses", { method: "POST", body: JSON.stringify({ label: newLabel.trim(), addressLine: newAddress.trim(), city: newCity.trim(), isPrimary: addresses.length === 0 }) }); setAddresses(current => [created, ...current]); setNewLabel(""); setNewAddress(""); setNewCity(""); setNotice("Address saved."); } catch (error) { setNotice(error instanceof Error ? error.message : "Address could not be saved."); } finally { setBusy(false); }
  };
  const editAddress = async (address: Address) => {
    const label = window.prompt("Address label", address.label);
    if (!label?.trim()) return;
    const value = window.prompt("Street address", address.addressLine);
    if (!value?.trim()) return;
    const city = window.prompt("City", address.city);
    if (!city?.trim()) return;
    try { const saved = await apiRequest<Address>(`/api/profile/addresses/${address.id}`, { method: "PATCH", body: JSON.stringify({ label: label.trim(), addressLine: value.trim(), city: city.trim() }) }); setAddresses(current => current.map(item => item.id === address.id ? saved : item)); setNotice("Address updated."); } catch (error) { setNotice(error instanceof Error ? error.message : "Address could not be updated."); }
  };

  return <section className="mx-auto max-w-5xl space-y-7">
    <Card className="p-5 sm:p-7">
      <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
        <div className="flex min-w-0 flex-1 items-center gap-4"><div className="flex size-14 shrink-0 items-center justify-center rounded-2xl bg-bite-tomato text-lg font-bold text-white">{profile.initials}</div><div className="min-w-0"><h2 className="truncate text-lg font-bold text-bite-ink">{name}</h2><p className="truncate text-sm text-bite-muted">{profile.email}</p><p className="mt-1 text-xs text-bite-muted">{profile.accountLabel} · bergabung {profile.memberSince}</p></div></div>
        <div className="flex flex-wrap gap-2"><button onClick={() => { setEditing(value => !value); setNotice(""); }} className="inline-flex min-h-8 items-center gap-1.5 rounded-full border border-bite-border px-3 text-xs font-semibold hover:bg-bite-surface"><Pencil size={14}/>{editing ? "Cancel edit" : "Edit profile"}</button><LogoutButton className="inline-flex"/></div>
      </div>
      {editing && <div className="mt-5 grid gap-3 border-t border-bite-border pt-5 sm:grid-cols-2"><label className="text-sm font-semibold">Display name<input className={inputClass} value={name} onChange={event => setName(event.target.value)}/></label><label className="text-sm font-semibold">Phone number<input className={inputClass} value={phone} onChange={event => setPhone(event.target.value)} placeholder="Phone number"/></label><div className="sm:col-span-2"><button disabled={busy} onClick={async () => { setBusy(true); try { const saved = await apiRequest<{fullName:string;phone:string|null}>("/api/profile", { method: "PATCH", body: JSON.stringify({ fullName: name.trim(), phone: phone.trim() }) }); setName(saved.fullName); setPhone(saved.phone ?? ""); setEditing(false); setNotice("Profile saved."); } catch (error) { setNotice(error instanceof Error ? error.message : "Profile could not be saved."); } finally { setBusy(false); } }} className="min-h-9 rounded-full bg-bite-tomato px-4 text-sm font-semibold text-white disabled:opacity-50">{busy ? "Saving…" : "Save profile"}</button></div></div>}
    </Card>

    {notice && <p role="status" className="rounded-xl bg-bite-green-soft px-4 py-3 text-sm font-semibold text-bite-green">{notice}</p>}

    <section aria-labelledby="personal-links-title"><div className="mb-3"><h2 id="personal-links-title" className="text-lg font-bold text-bite-ink">Account & activity</h2></div><div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{quickLinks.map(({ href, title, description, icon: Icon }) => <Link key={href} href={href} className="group flex min-h-24 items-center gap-4 rounded-2xl border border-bite-border bg-white p-4 transition-colors hover:border-bite-tomato/50 hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-bite-tomato"><span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-bite-orange-soft text-bite-tomato"><Icon size={20}/></span><span className="min-w-0 flex-1"><span className="block font-bold text-bite-ink">{title}</span><span className="mt-1 block text-xs leading-5 text-bite-muted">{description}</span></span><ArrowRight size={17} className="shrink-0 text-bite-muted transition-transform group-hover:translate-x-0.5"/></Link>)}</div></section>

    <Card id="addresses" className="p-5"><div className="flex items-start justify-between gap-4"><div><h2 className="text-lg font-bold text-bite-ink">Saved addresses</h2><p className="mt-1 text-sm text-bite-muted">Choose a primary address or add another.</p></div><MapPin className="text-bite-tomato" size={20}/></div><ul className="mt-4 divide-y divide-bite-border">{addresses.map(address => <li key={address.id} className="flex flex-wrap items-center gap-3 py-3"><div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><p className="font-semibold text-bite-ink">{address.label}</p>{address.isPrimary && <span className="rounded-full bg-bite-green-soft px-2.5 py-1 text-[10px] font-bold text-bite-green">Primary</span>}</div><p className="mt-1 text-sm text-bite-muted">{address.addressLine}, {address.city}</p></div><div className="flex gap-2">{!address.isPrimary && <button onClick={async () => { try { const saved = await apiRequest<Address>(`/api/profile/addresses/${address.id}/primary`, { method: "POST" }); setAddresses(current => current.map(item => ({ ...item, isPrimary: item.id === saved.id }))); setNotice("Primary address updated."); } catch (error) { setNotice(error instanceof Error ? error.message : "Could not update primary address."); } }} className="min-h-8 rounded-full border border-bite-border px-3 text-xs font-semibold">Set primary</button>}<button onClick={() => void editAddress(address)} className="min-h-8 rounded-full border border-bite-border px-3 text-xs font-semibold">Edit</button><button aria-label={`Delete ${address.label}`} onClick={async () => { if (window.confirm(`Delete ${address.label}?`)) { try { await apiRequest(`/api/profile/addresses/${address.id}`, { method: "DELETE" }); setAddresses(current => current.filter(item => item.id !== address.id)); setNotice("Address deleted."); } catch (error) { setNotice(error instanceof Error ? error.message : "Address could not be deleted."); } } }} className="flex size-8 items-center justify-center rounded-full border border-bite-border text-bite-muted hover:text-bite-tomato"><Trash2 size={14}/></button></div></li>)}</ul><div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-[0.6fr_1.4fr_0.7fr_auto]"><input aria-label="Address label" value={newLabel} onChange={event => setNewLabel(event.target.value)} placeholder="Address label" className="min-h-9 rounded-xl border border-bite-border px-3 text-sm"/><input aria-label="Street address" value={newAddress} onChange={event => setNewAddress(event.target.value)} placeholder="Street address" className="min-h-9 rounded-xl border border-bite-border px-3 text-sm"/><input aria-label="City" value={newCity} onChange={event => setNewCity(event.target.value)} placeholder="City" className="min-h-9 rounded-xl border border-bite-border px-3 text-sm"/><button disabled={busy} onClick={() => void addAddress()} className="inline-flex min-h-9 items-center justify-center gap-1.5 rounded-full bg-bite-tomato px-3.5 text-sm font-semibold text-white disabled:opacity-50"><Plus size={15}/>Add</button></div></Card>
  </section>;
}
