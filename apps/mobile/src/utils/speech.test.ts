import { describe, expect, it } from 'vitest';
import { speakableText, speechLanguage } from './speech';

describe('speechLanguage', () => {
  it('reads Bangla text in Bangla', () => {
    expect(speechLanguage('জ্বর কতদিন ধরে?')).toBe('bn-BD');
  });

  it('reads mixed text with any Bangla in Bangla', () => {
    expect(speechLanguage('Napa খাচ্ছেন?')).toBe('bn-BD');
  });

  it('reads English text in English', () => {
    expect(speechLanguage('How long have you had the fever?')).toBe('en-US');
  });
});

describe('speakableText', () => {
  it('drops a trailing ellipsis', () => {
    expect(speakableText('আপনার কি সমস্যা হচ্ছে বাংলায় বলুন...')).toBe(
      'আপনার কি সমস্যা হচ্ছে বাংলায় বলুন',
    );
    expect(speakableText('Tell us what is bothering you…')).toBe('Tell us what is bothering you');
  });

  it('collapses whitespace and keeps question marks', () => {
    expect(speakableText('  How long\n has it  hurt?  ')).toBe('How long has it hurt?');
  });
});
