import { en } from '@content/strings/en';
import type { SettingsStore } from '@game/stores/settings.store';
import type { ReactElement } from 'react';
import { useStore } from 'zustand';
import { SelectField } from './SelectField';
import { LANGUAGES } from './settings-model';

export type LanguageSectionProps = { readonly settings: SettingsStore };

/** Language: a stub until translations (English is what exists; Hindi is stored and "coming"). */
export function LanguageSection({ settings }: LanguageSectionProps): ReactElement {
  const s = en.settings.language;
  const language = useStore(settings, (st) => st.language);
  return (
    <SelectField
      label={s.label}
      hint={language === 'hi' ? s.hiComing : undefined}
      value={language}
      options={LANGUAGES}
      labels={s.options}
      optionLang={{ hi: 'hi' }}
      onChange={(next) => settings.getState().update({ language: next })}
    />
  );
}
