import type { Problem } from './problems.ts';

/** The words the AI model may write about one problem. */
export interface Claim {
  ref: string;
  title: string;
  explanation: string;
  likelyReason: string;
  action: string;
}

const PROMISE = /\bguarantee[ds]?\b|\b(?:will|shall|going to|is certain to|is sure to|you'll|you’ll)\b[^.]{0,60}\b(?:rank|ranking|rankings|traffic|visits|visitors|clicks|leads|calls|customers|sales|position|first page|top)\b|\b(?:first page|page one|top|number one|#1)\b[^.]{0,20}\bof google\b|\b(?:double|triple|boost)\b[^.]{0,30}\b(?:traffic|leads|rankings?|sales)\b/i;
const CERTAIN = /\bthe (?:main |real |only |root |exact |primary |biggest )?(?:reason|cause)\b|\bis why\b|\b(?:causes|caused by|because of this,? (?:the|your|google))\b|\bdefinitely\b|\bcertainly\b|\bproves?\b/i;
const BOUNCE_BLAME = /\bbounc\w*[^.]{0,80}\b(?:rank\w*|google|position)\b|\b(?:rank\w*|google|position)\b[^.]{0,80}\bbounc/i;
const BOUNCE_OK = /\bnot (?:evidence|a (?:known )?(?:reason|cause|sign|ranking factor)|proof)\b|\bsays nothing\b|\bdoes not (?:affect|change|explain)\b/i;
/** Subjects this tool has no data on. They may only be mentioned when the finding does. */
const OUTSIDE = /\b(?:backlinks?|domain authority|penalt(?:y|ies)|penali[sz]ed|algorithm|manual action|spam|hacked|social media|google business profile|google maps|reviews?|testimonials?|core web vitals|e-e-a-t)\b/gi;

const numbers = (text: string) => text.match(/\d+(?:[.,]\d+)*/g)?.map((n) => n.replaceAll(',', '')) ?? [];

/**
 * Checks one claim against the finding it cites. Returns why it is rejected, or null.
 * "allowed" is all the text the claim may draw facts from.
 */
export function rejectReason(claim: Claim, allowed: string | null): string | null {
  if (allowed === null) return `cites ${claim.ref || 'nothing'}, which is not a finding`;
  const parts = [claim.title, claim.explanation, claim.likelyReason, claim.action];
  if (parts.some((p) => typeof p !== 'string' || !p.trim())) return 'is incomplete';
  if (parts.some((p) => p.length > 700)) return 'is too long';
  const text = parts.join('. ');
  const source = allowed.toLowerCase();

  const promise = PROMISE.exec(text);
  if (promise) return `promises a result ("${promise[0]}")`;
  const certain = CERTAIN.exec(text);
  if (certain) return `states a cause as certain ("${certain[0]}")`;
  if (!/\b(?:likely|may|might|could|can)\b/i.test(claim.likelyReason)) return 'does not say the reason is only likely';
  for (const sentence of text.split(/(?<=[.!?])\s+/)) {
    if (BOUNCE_BLAME.test(sentence) && !BOUNCE_OK.test(sentence)) return 'links bounce rate to ranking';
  }
  const known = new Set(numbers(allowed));
  const invented = numbers(text).find((n) => !known.has(n));
  if (invented) return `has a number that is not in the evidence (${invented})`;
  const address = text.match(/https?:\/\/[^\s"'<>),]+|(?<![\w/])\/[a-z0-9][\w/-]*/gi)?.map((u) => u.replace(/[.:;]+$/, '')).find((u) => !source.includes(u.toLowerCase()));
  if (address) return `has an address that is not in the evidence (${address})`;
  const quote = [...text.matchAll(/["“]([^"”]{3,})["”]/g)].map((m) => m[1]!).find((q) => !source.includes(q.toLowerCase().replace(/[.,]$/, '')));
  if (quote) return `quotes something that is not in the evidence ("${quote}")`;
  const outside = text.match(OUTSIDE)?.find((w) => !source.includes(w.toLowerCase()));
  if (outside) return `brings up something that was not checked (${outside})`;
  return null;
}

/** The facts a claim about this problem may use. */
export function allowedText(p: Problem): string {
  return [p.message, p.title, p.explanation, p.likelyReason, p.action, String(p.items.length), ...p.items.flatMap((i) => [i.url, i.message, i.evidence])].join('\n');
}
