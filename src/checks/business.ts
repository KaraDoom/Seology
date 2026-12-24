import type { Finding } from '../types.ts';
import { list, notChecked, passed, plural, problem, type Check } from './context.ts';
import { containsAll, keywords } from './words.ts';

const LOCAL_TYPE = /^(?:LocalBusiness|AnimalShelter|AutomotiveBusiness|ChildCare|DryCleaningOrLaundry|EmergencyService|EmploymentAgency|EntertainmentBusiness|FinancialService|FoodEstablishment|GovernmentOffice|HealthAndBeautyBusiness|HomeAndConstructionBusiness|InternetCafe|LegalService|Library|LodgingBusiness|MedicalBusiness|ProfessionalService|RadioStation|RealEstateAgent|RecyclingCenter|SelfStorage|ShoppingCenter|SportsActivityLocation|Store|TouristInformationCenter|TravelAgency|Electrician|GeneralContractor|HVACBusiness|HousePainter|Locksmith|MovingCompany|Plumber|RoofingContractor|Attorney|Notary|Dentist|Physician|MedicalClinic|Optician|Pharmacy|VeterinaryCare|BeautySalon|DaySpa|HairSalon|HealthClub|NailSalon|TattooParlor|AutoRepair|AutoBodyShop|AutoDealer|AutoWash|GasStation|Bakery|BarOrPub|Brewery|CafeOrCoffeeShop|FastFoodRestaurant|IceCreamShop|Restaurant|Winery|BedAndBreakfast|Hostel|Hotel|Motel|Resort|AccountingService|InsuranceAgency|\w+Store|\w+Shop)$/;

const typesOf = (node: Record<string, unknown>) => [node['@type']].flat().filter((t): t is string => typeof t === 'string').map((t) => t.split(/[/:]/).pop()!);

export const structuredData: Check = {
  id: 'structured_data',
  title: 'Structured data (business facts for Google)',
  run({ content, site }) {
    if (!content.length) return [notChecked(this.id, site, 'No page content could be read.')];
    const out: Finding[] = [];
    const types = new Set<string>();
    const businesses: { url: string; node: Record<string, unknown> }[] = [];
    for (const page of content) {
      const { nodes, errors, microdataTypes } = page.data.structuredData;
      for (const error of errors) {
        out.push(problem(this.id, page.url, 'medium', 'high', 'A block of structured data is broken, so Google ignores it.', error));
      }
      for (const type of microdataTypes) types.add(type);
      for (const node of nodes) {
        for (const type of typesOf(node)) types.add(type);
        if (typesOf(node).some((t) => LOCAL_TYPE.test(t))) businesses.push({ url: page.url, node });
      }
    }
    const marked = [...types].some((t) => LOCAL_TYPE.test(t));
    if (!marked) {
      out.push(problem(this.id, site, 'low', 'medium', 'The site does not describe the business in a form made for search engines. Adding it can help Google understand the business, but does not raise rankings by itself.',
        types.size ? `Types found: ${list(types, 10)}` : `No structured data on ${plural(content.length, 'page')}`));
    }
    // The same business is often repeated on every page, so report each gap once.
    const seen = new Set<string>();
    for (const { url, node } of businesses) {
      const missing = ['name', 'address', 'telephone'].filter((key) => !node[key]);
      const key = missing.join();
      // A bare reference to a business described elsewhere is not a gap.
      if (!missing.length || missing.length === 3 || seen.has(key)) continue;
      seen.add(key);
      out.push(problem(this.id, url, 'low', 'high', 'The business description for search engines is incomplete.', `${typesOf(node).join(', ')} has no ${missing.join(', ')}`));
    }
    return out.length ? out : [passed(this.id, site, 'Structured data for the business is present and readable.', `Types found: ${list(types, 10)}`)];
  },
};

const PHONE = /(?<![\d.,/-])(?:\+|\(?0|\(?[1-9])[\d\s().\u00a0-]{8,18}\d(?![\d/])/g;
const DATE_LIKE = /^\d{4}\s*-\s*\d{4}\b|^\d{1,4}[.-]\d{1,2}[.-]\d{2,4}\b/;
export const STREET = /\b\d{1,5}[A-Za-z]?,?\s+(?:[A-Z][\w'’.-]*\s+){1,4}(?:Street|St|Road|Rd|Avenue|Ave|Lane|Ln|Drive|Dr|Boulevard|Blvd|Way|Court|Ct|Place|Pl|Square|Sq|Highway|Hwy|Parkway|Pkwy|Close|Crescent|Terrace|Quay|Parade)\b/;
export const POSTCODE = /\b(?:[A-Z]{1,2}\d[A-Z\d]? \d[A-Z]{2}|[A-Z]\d[A-Z] \d[A-Z]\d|[A-Z]{2},? \d{5}(?:-\d{4})?)\b/;

export function findPhones(text: string): string[] {
  return [...text.matchAll(PHONE)].map((m) => m[0].trim()).filter((p) => {
    const digits = p.replace(/\D/g, '');
    return digits.length >= (/^[+(0]/.test(p) ? 9 : 10) && digits.length <= 15 && !DATE_LIKE.test(p);
  });
}

export function findAddress(text: string): string | null {
  const hit = STREET.exec(text) ?? POSTCODE.exec(text);
  return hit ? text.slice(Math.max(0, hit.index - 10), hit.index + 80).trim() : null;
}

/** Last nine digits, so +44 161... and 0161... count as the same number. */
const phoneKey = (phone: string) => phone.replace(/\D/g, '').slice(-9);

export const contact: Check = {
  id: 'contact_details',
  title: 'Visible phone, address and city',
  run({ content, input, site, complete }) {
    if (!content.length) return [notChecked(this.id, site, 'No page content could be read.')];
    const out: Finding[] = [];
    const sure = complete ? 'medium' : 'low';
    const pages = plural(content.length, 'page');

    const linked = content.flatMap((p) => p.data.telLinks.map((phone) => ({ phone, url: p.url })));
    const written = content.flatMap((p) => findPhones(p.data.text).map((phone) => ({ phone, url: p.url })));
    const phone = linked[0] ?? written[0];
    if (phone) out.push(passed(this.id, phone.url, 'A phone number is visible.', phone.phone, linked.length ? 'high' : 'medium'));
    else out.push(problem(this.id, site, 'medium', sure, 'No phone number was recognised on the site.', `No phone link or number in the text of ${pages}. A number inside an image cannot be seen by this check`));

    const visible = new Set([...linked, ...written].map((p) => phoneKey(p.phone)));
    const declared = content.flatMap((p) => p.data.structuredData.nodes.map((n) => n.telephone).filter((t): t is string => typeof t === 'string').map((t) => ({ t, url: p.url })));
    const mismatch = declared.find((d) => visible.size && !visible.has(phoneKey(d.t)));
    if (mismatch) out.push(problem(this.id, mismatch.url, 'medium', 'medium', 'The phone number given to search engines is not the one visitors see.', `Structured data: ${mismatch.t}. Visible: ${phone!.phone}`));

    let address: { text: string; url: string } | null = null;
    for (const p of content) {
      const text = p.data.addressTags.find((a) => /\d/.test(a) && /\p{L}{3}/u.test(a) && !/^[\d\s()+.-]+$/.test(a) && findAddress(a)) ?? findAddress(p.data.text);
      if (text) {
        address = { text, url: p.url };
        break;
      }
    }
    if (address) out.push(passed(this.id, address.url, 'A street address or postcode is visible.', address.text, 'medium'));
    else out.push(problem(this.id, site, 'low', 'low', 'No address was recognised. This check knows UK, US and Canadian formats best, so look at the contact page yourself. Businesses that travel to customers may leave it out on purpose.', `No address pattern in the text of ${pages}`));

    const city = keywords(input.city);
    if (!city.length) out.push(notChecked(this.id, site, 'No city was entered.'));
    else {
      const where = content.find((p) => containsAll(`${p.data.title ?? ''} ${p.data.text}`, city));
      out.push(where
        ? passed(this.id, where.url, `The site mentions ${input.city}.`, `Found on ${where.url}`)
        : problem(this.id, site, 'high', complete ? 'high' : 'low', `The site never mentions ${input.city}, so Google has little reason to show it for local searches there.`, `"${input.city}" is not in the text of ${pages}`));
    }
    return out;
  },
};
