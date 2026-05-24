import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export const ARABIC_SPECIALTIES: Record<string, string> = {
  Cardiology: "طب القلب",
  Pediatrics: "طب الأطفال",
  Neurology: "طب الأعصاب",
  Orthopedics: "العظام والمفاصل",
  "General Medicine": "طب عام",
  "Internal Medicine": "الأمراض الباطنية",
};

export function translateSpecialty(val: string): string {
  return ARABIC_SPECIALTIES[val] ?? val;
}
