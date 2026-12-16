"use client";

import Link from "next/link";
import { useState } from "react";
import { Activity, ArrowRight, Bell, Heart, MapPin, Pencil, Plus, Store, Trash2 } from "lucide-react";
import Card from "@/components/ui/card";
import LogoutButton from "@/components/layout/logout-button";

type Address = { id: number; label: string; address: string; primary: boolean };
type Profile = { displayName: string; email: string; initials: string; accountLabel: string; memberSince: string };

const quickLinks = [
  { href: "/profile#addresses", title: "Buku alamat", description: "Atur alamat dan alamat utama", icon: MapPin },
  { href: "/favorites", title: "Favorit", description: "Restoran dan menu tersimpan", icon: Heart },
  { href: "/history", title: "Riwayat aktivitas", description: "Lihat aktivitas jelajahmu", icon: Activity },
  { href: "/notifications", title: "Notifikasi", description: "Pembaruan pengajuan dan promosi", icon: Bell },
  { href: "/umkm", title: "Ruang UMKM", description: "Kelola pengajuan dan promosi bisnis", icon: Store },
];

const inputClass = "mt-1 min-h-10 w-full rounded-xl border border-bite-border bg-white px-3 text-sm outline-none focus:border-bite-tomato focus:ring-2 focus:ring-bite-tomato/15";

export default function ProfileHome({ profile }: { profile: Profile }) {
  const [name, setName] = useState(profile.displayName);
  const [phone, setPhone] = useState("");
  const [editing, setEditing] = useState(false);
  const [notice, setNotice] = useState("");
  const [addresses, setAddresses] = useState<Address[]>([
    { id: 1, label: "Rumah", address: "Jl. Contoh No. 12, Bandung", primary: true },
  ]);
  const [newLabel, setNewLabel] = useState("");
  const [newAddress, setNewAddress] = useState("");

  const addAddress = () => {
    if (!newLabel.trim() || !newAddress.trim()) { setNotice("Lengkapi nama dan alamat sebelum menyimpan."); return; }
    setAddresses(current => [...current, { id: Date.now(), label: newLabel.trim(), address: newAddress.trim(), primary: current.length === 0 }]);
    setNewLabel(""); setNewAddress(""); setNotice("Alamat tersimpan pada sesi ini.");
  };
  const editAddress = (address: Address) => {
    const label = window.prompt("Nama alamat", address.label);
    if (!label?.trim()) return;
    const value = window.prompt("Alamat lengkap", address.address);
    setAddresses(current => current.map(item => item.id === address.id ? { ...item, label: label.trim(), address: value?.trim() || item.address } : item));
    setNotice("Alamat diperbarui pada sesi ini.");
  };

  return <section className="mx-auto max-w-5xl space-y-7">
    <div><p className="text-sm font-semibold text-bite-tomato">Akunmu</p><h1 className="mt-1 text-3xl font-extrabold tracking-[-0.04em] text-bite-ink">Profil</h1><p className="mt-2 text-sm text-bite-muted">Kelola informasi akun dan pilih area yang ingin dibuka.</p></div>

    <Card className="p-5 sm:p-7">
      <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
        <div className="flex min-w-0 flex-1 items-center gap-4"><div className="flex size-14 shrink-0 items-center justify-center rounded-2xl bg-bite-tomato text-lg font-bold text-white">{profile.initials}</div><div className="min-w-0"><h2 className="truncate text-lg font-bold text-bite-ink">{name}</h2><p className="truncate text-sm text-bite-muted">{profile.email}</p><p className="mt-1 text-xs text-bite-muted">{profile.accountLabel} · bergabung {profile.memberSince}</p></div></div>
        <div className="flex flex-wrap gap-2"><button onClick={() => { setEditing(value => !value); setNotice(""); }} className="inline-flex min-h-8 items-center gap-1.5 rounded-full border border-bite-border px-3 text-xs font-semibold hover:bg-bite-surface"><Pencil size={14}/>{editing ? "Tutup edit" : "Edit profil"}</button><LogoutButton className="inline-flex"/></div>
      </div>
      {editing && <div className="mt-5 grid gap-3 border-t border-bite-border pt-5 sm:grid-cols-2"><label className="text-sm font-semibold">Nama tampilan<input className={inputClass} value={name} onChange={event => setName(event.target.value)}/></label><label className="text-sm font-semibold">Nomor telepon<input className={inputClass} value={phone} onChange={event => setPhone(event.target.value)} placeholder="08xx-xxxx-xxxx"/></label><div className="sm:col-span-2"><button onClick={() => { setEditing(false); setNotice("Profil demo tersimpan pada sesi ini."); }} className="min-h-9 rounded-full bg-bite-tomato px-4 text-sm font-semibold text-white">Simpan profil</button></div></div>}
    </Card>

    {notice && <p role="status" className="rounded-xl bg-bite-green-soft px-4 py-3 text-sm font-semibold text-bite-green">{notice}</p>}

    <section aria-labelledby="personal-links-title"><div className="mb-3"><h2 id="personal-links-title" className="text-lg font-bold text-bite-ink">Akun dan aktivitas</h2><p className="mt-1 text-sm text-bite-muted">Pilih bagian yang ingin Anda kelola.</p></div><div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{quickLinks.map(({ href, title, description, icon: Icon }) => <Link key={href} href={href} className="group flex min-h-24 items-center gap-4 rounded-2xl border border-bite-border bg-white p-4 transition-colors hover:border-bite-tomato/50 hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-bite-tomato"><span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-bite-orange-soft text-bite-tomato"><Icon size={20}/></span><span className="min-w-0 flex-1"><span className="block font-bold text-bite-ink">{title}</span><span className="mt-1 block text-xs leading-5 text-bite-muted">{description}</span></span><ArrowRight size={17} className="shrink-0 text-bite-muted transition-transform group-hover:translate-x-0.5"/></Link>)}</div></section>

    <Card id="addresses" className="p-5"><div className="flex items-start justify-between gap-4"><div><h2 className="text-lg font-bold text-bite-ink">Alamat tersimpan</h2><p className="mt-1 text-sm text-bite-muted">Pilih alamat utama atau tambahkan alamat lain.</p></div><MapPin className="text-bite-tomato" size={20}/></div><ul className="mt-4 divide-y divide-bite-border">{addresses.map(address => <li key={address.id} className="flex flex-wrap items-center gap-3 py-3"><div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><p className="font-semibold text-bite-ink">{address.label}</p>{address.primary && <span className="rounded-full bg-bite-green-soft px-2.5 py-1 text-[10px] font-bold text-bite-green">Utama</span>}</div><p className="mt-1 text-sm text-bite-muted">{address.address}</p></div><div className="flex gap-2">{!address.primary && <button onClick={() => setAddresses(current => current.map(item => ({ ...item, primary: item.id === address.id })))} className="min-h-8 rounded-full border border-bite-border px-3 text-xs font-semibold">Jadikan utama</button>}<button onClick={() => editAddress(address)} className="min-h-8 rounded-full border border-bite-border px-3 text-xs font-semibold">Edit</button><button aria-label={`Hapus alamat ${address.label}`} onClick={() => { if (window.confirm(`Hapus alamat ${address.label}?`)) setAddresses(current => current.filter(item => item.id !== address.id)); }} className="flex size-8 items-center justify-center rounded-full border border-bite-border text-bite-muted hover:text-bite-tomato"><Trash2 size={14}/></button></div></li>)}</ul><div className="mt-4 grid gap-2 sm:grid-cols-[0.6fr_1.4fr_auto]"><input aria-label="Nama alamat" value={newLabel} onChange={event => setNewLabel(event.target.value)} placeholder="Contoh: Kantor" className="min-h-9 rounded-xl border border-bite-border px-3 text-sm"/><input aria-label="Alamat lengkap" value={newAddress} onChange={event => setNewAddress(event.target.value)} placeholder="Alamat lengkap" className="min-h-9 rounded-xl border border-bite-border px-3 text-sm"/><button onClick={addAddress} className="inline-flex min-h-9 items-center justify-center gap-1.5 rounded-full bg-bite-tomato px-3.5 text-sm font-semibold text-white"><Plus size={15}/>Tambah</button></div><p className="mt-3 text-xs text-bite-muted">Perubahan profil dan alamat ini disimpan sebagai simulasi lokal.</p></Card>
  </section>;
}
