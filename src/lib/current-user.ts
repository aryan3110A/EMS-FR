'use client';

import { useEffect, useState } from 'react';
import type { User } from './api';

const KEY = 'ems_user';
const EVENT = 'ems-user-updated';

export function readCurrentUser(): Partial<User> {
  if (typeof window === 'undefined') return {};
  try {
    return JSON.parse(localStorage.getItem(KEY) || '{}');
  } catch {
    return {};
  }
}

/** Store a fresh profile (e.g. from /auth/me) and notify every mounted useCurrentUser(). */
export function writeCurrentUser(user: Partial<User>) {
  const merged = { ...readCurrentUser(), ...user };
  localStorage.setItem(KEY, JSON.stringify(merged));
  window.dispatchEvent(new Event(EVENT));
}

/**
 * Current user from localStorage, kept in sync after the AuthGuard refreshes the profile.
 * The backend enforces every permission; this only drives what the UI shows.
 */
export function useCurrentUser(): Partial<User> {
  const [user, setUser] = useState<Partial<User>>({});
  useEffect(() => {
    const sync = () => setUser(readCurrentUser());
    sync();
    window.addEventListener(EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, []);
  return user;
}

/** 22.12.26 RF-01/02: restricted users (e.g. Nedra operator) see only their own plant. */
export function isLocationRestricted(user: Partial<User>) {
  return user.inventoryScope === 'OWN_LOCATION' && !!user.homeLocationId;
}

/** Mirrors LocationAccessService.canModify on the backend. */
export function canModifyLocation(user: Partial<User>, locationId?: string | null) {
  if (!locationId || !user.role) return false;
  if (user.role === 'SUPER_ADMIN') return true;
  if (!user.homeLocationId) return true;
  return user.homeLocationId === locationId;
}

/** 22.12.26 RF-07/08: mirrors LocationAccessService.canSellLocally (Owner or Bhramanwada operator). */
export function canSellLocally(user: Partial<User>) {
  return user.role === 'SUPER_ADMIN' || user.homeLocationCode === 'BHRAMANWADA';
}
