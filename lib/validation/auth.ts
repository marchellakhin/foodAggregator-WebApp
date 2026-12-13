const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validateName(name: string): string | undefined {
  if (!name.trim()) {
    return "Nama wajib diisi.";
  }

  return undefined;
}

export function validateEmail(email: string): string | undefined {
  if (!email.trim()) {
    return "Email wajib diisi.";
  }

  if (!emailPattern.test(email.trim())) {
    return "Masukkan alamat email yang valid.";
  }

  return undefined;
}

export function validatePassword(password: string): string | undefined {
  if (!password) {
    return "Password wajib diisi.";
  }

  if (password.length < 6) {
    return "Password minimal 6 karakter.";
  }

  return undefined;
}

export function validatePasswordConfirmation(
  password: string,
  confirmation: string,
): string | undefined {
  if (!confirmation) {
    return "Konfirmasi password wajib diisi.";
  }

  if (password !== confirmation) {
    return "Konfirmasi password belum sama.";
  }

  return undefined;
}
