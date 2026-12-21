"use client";
/** The language choice as a dropdown: the sign-in pages and the profile menu. */
import { useLang } from "@/i18n/lang";
import { LANGS, type Lang } from "@/i18n/translate";
import { Icon } from "./basics";
import { Dropdown } from "./Dropdown";

export function LangMenu({ variant = "ghost", align, onChange }: { variant?: "ghost" | "field"; align?: "right"; onChange?: (lang: Lang) => void }) {
  const { lang, setLang } = useLang();
  return (
    <Dropdown
      variant={variant}
      align={align}
      name="Language"
      icon={<Icon name="globe" />}
      value={lang}
      options={LANGS.map(([k, n]) => ({ value: k, label: n, hint: k.toUpperCase(), typed: true }))}
      onChange={(v) => {
        setLang(v as Lang);
        onChange?.(v as Lang);
      }}
    />
  );
}
