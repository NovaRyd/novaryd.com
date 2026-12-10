#!/usr/bin/env node
// Generates advertiser-facing pages and llms.txt from data/advertising.json.
// Usage: node scripts/build-ad-data.mjs
//
// Inputs:  data/advertising.json, templates/advertisers.template.html
// Outputs: advertisers.html, llms.txt
// Also warns if index.html contact details drift from the data file.

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => readFileSync(resolve(root, p), "utf8");
const data = JSON.parse(read("data/advertising.json"));

const escapeHtml = (s) =>
  String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const inr = (n) => "₹" + Number(n).toLocaleString("en-IN");
const num = (n) => Number(n).toLocaleString("en-IN");
const position = (id) => {
  const p = data.pricing.positions.find((x) => x.id === id);
  if (!p) throw new Error(`Unknown position id: ${id}`);
  return p;
};

// Resolve a single token. Returns a plain (unescaped) string.
function resolveToken(key) {
  if (key.startsWith("price:")) return inr(position(key.slice(6)).priceMonthly);
  if (key === "contact.adsPhoneDisplay") return data.contact.adsPhoneDisplay;
  const value = key.split(".").reduce((o, k) => (o == null ? undefined : o[k]), data);
  if (value === undefined) throw new Error(`Unknown token: {{${key}}}`);
  if (typeof value === "number") return num(value);
  if (Array.isArray(value)) return value.join(", ");
  return String(value);
}

// Replace {{token}} placeholders. Blocks are handled separately.
function fill(text, { escape = false } = {}) {
  return text.replace(/\{\{([^}]+)\}\}/g, (_, raw) => {
    const key = raw.trim();
    const v = resolveToken(key);
    return escape ? escapeHtml(v) : v;
  });
}

// ---------- HTML blocks ----------

function pricingRows() {
  return data.pricing.positions
    .map((p, i) => {
      const bg = i % 2 ? ' class="border-t border-gray-200 bg-gray-50"' : ' class="border-t border-gray-200"';
      return `                            <tr${bg}>
                                <td class="py-3 px-4 font-medium">${escapeHtml(p.name)}</td>
                                <td class="py-3 px-4">${p.widthCm} &times; ${p.heightCm} cm</td>
                                <td class="py-3 px-4 text-right font-semibold">${inr(p.priceMonthly)}</td>
                            </tr>`;
    })
    .join("\n");
}

function fleetRows() {
  const f = data.fleet;
  const rows = [
    ["Active electric auto-rickshaws", num(f.activeElectricAutoRickshaws)],
    ["Fleet electrification", `${f.electrificationPercent}%`],
    ["Advertising positions per vehicle", num(f.positionsPerVehicle)],
    ["Total advertising inventory", `${num(f.totalPositions)} positions`],
    ["Average daily distance per vehicle", `~${num(f.avgDailyKmPerVehicle)} km`],
    ["Combined daily fleet distance", `~${num(f.combinedDailyKm)} km`],
    ["Monthly distance per vehicle (30-day month)", `~${num(f.monthlyKmPerVehicle)} km`],
    ["Combined monthly fleet distance (30-day month)", `~${num(f.combinedMonthlyKm)} km`],
    ["Typical operating schedule", `${f.operatingHoursPerDay} hours/day, ${f.operatingDaysPerWeek} days/week`],
  ];
  return rows
    .map(
      ([label, value], i) =>
        `                            <tr class="border-t border-gray-200${i % 2 ? " bg-gray-50" : ""}"><td class="py-2.5 px-4">${escapeHtml(label)}</td><td class="py-2.5 px-4 text-right font-medium">${escapeHtml(value)}</td></tr>`
    )
    .join("\n");
}

function measurementRows() {
  return data.measurement
    .map((m, i) => {
      const highlight = m.availability === "Available" ? " text-novaryd-dark-green" : "";
      return `                            <tr class="border-t border-gray-200${i % 2 ? " bg-gray-50" : ""}"><td class="py-2.5 px-4">${escapeHtml(m.capability)}</td><td class="py-2.5 px-4 text-right font-medium${highlight}">${escapeHtml(m.availability)}</td></tr>`;
    })
    .join("\n");
}

function faqHtml() {
  return data.faqs
    .map(
      (f) => `                    <details class="bg-neutral-100 rounded-lg p-5">
                        <summary class="font-semibold cursor-pointer">${escapeHtml(f.q)}</summary>
                        <p class="mt-3 text-slate-600">${fill(f.a, { escape: true })}</p>
                    </details>`
    )
    .join("\n");
}

// ---------- Structured data ----------

function jsonLd() {
  const c = data.company;
  const sameAs = [c.googleBusinessProfileCanonical || c.googleBusinessProfile, ...(data.social ? Object.values(data.social) : [])].filter(Boolean);
  const graph = [
    {
      "@type": "Organization",
      "@id": `${c.website}/#organization`,
      name: c.brandName,
      legalName: c.legalName,
      foundingDate: c.incorporated,
      founder: { "@type": "Person", name: c.founder, jobTitle: "Founder and CEO" },
      url: `${c.website}/`,
      logo: `${c.website}/assets/NovaRyd_Logo.webp`,
      address: { "@type": "PostalAddress", addressLocality: "Mumbai", addressRegion: "Maharashtra", addressCountry: "IN" },
      contactPoint: [
        {
          "@type": "ContactPoint",
          contactType: "sales",
          email: data.contact.adsEmail,
          telephone: `+${data.contact.adsPhoneE164.replace(/^\+/, "")}`,
          areaServed: "IN",
          availableLanguage: ["en", "hi", "mr"],
        },
        { "@type": "ContactPoint", contactType: "customer support", email: data.contact.supportEmail, areaServed: "IN" },
      ],
      sameAs,
    },
    {
      "@type": "Service",
      name: "NovaRyd Electric Auto-Rickshaw Transit Advertising",
      serviceType: "Mobile Out-of-Home (OOH) Transit Advertising",
      description:
        "Illuminated exterior and interior advertising panels on NovaRyd's 100% electric auto-rickshaw fleet in Mumbai, with GPS vehicle tracking, route heatmaps on request, photographic proof of installation, and QR-code engagement tracking.",
      provider: { "@id": `${c.website}/#organization` },
      areaServed: [
        { "@type": "City", name: "Mumbai", addressCountry: "IN" },
        ...data.coverage.areas.map((a) => ({ "@type": "Place", name: `${a}, Mumbai` })),
      ],
      hasOfferCatalog: {
        "@type": "OfferCatalog",
        name: "Mumbai Electric Auto-Rickshaw Introductory Advertising Rates",
        itemListElement: data.pricing.positions.map((p) => ({
          "@type": "Offer",
          name: `${p.name} (${p.widthCm} x ${p.heightCm} cm) - Introductory Rate`,
          description: `${p.name} on a NovaRyd electric auto-rickshaw in Mumbai. Includes standard printing and installation. ${data.pricing.notice}`,
          priceSpecification: {
            "@type": "UnitPriceSpecification",
            price: p.priceMonthly,
            priceCurrency: data.pricing.currency,
            unitText: "MONTH",
          },
        })),
      },
    },
    {
      "@type": "FAQPage",
      mainEntity: data.faqs.map((f) => ({
        "@type": "Question",
        name: f.q,
        acceptedAnswer: { "@type": "Answer", text: fill(f.a) },
      })),
    },
  ];
  return JSON.stringify({ "@context": "https://schema.org", "@graph": graph }, null, 2)
    .split("\n")
    .map((l, i) => (i === 0 ? l : "    " + l))
    .join("\n");
}

// ---------- llms.txt ----------

function llmsTxt() {
  const c = data.company;
  const p = data.pricing;
  const f = data.fleet;
  const m = data.pilotMilestones;
  const lines = [];
  lines.push("# NovaRyd");
  lines.push("");
  lines.push(
    `> NovaRyd (${c.legalName}) is an electric auto-rickshaw ride-hailing and mobile out-of-home (OOH) transit advertising company operating in Mumbai, Maharashtra, India.`
  );
  lines.push("");
  lines.push("## Company Information");
  lines.push("");
  lines.push(`- **Legal Name:** ${c.legalName}`);
  lines.push(`- **Brand Name:** ${c.brandName}`);
  lines.push(`- **Incorporation Date:** ${c.incorporated}`);
  lines.push(`- **Commercial Launch:** ${c.commercialLaunch}`);
  lines.push(`- **Founder and CEO:** ${c.founder}`);
  lines.push(`- **Headquarters:** ${c.headquarters}`);
  lines.push(`- **Website:** ${c.website}`);
  lines.push(`- **Advertising Enquiries:** ${data.contact.adsEmail}`);
  lines.push(`- **Advertising Phone:** ${data.contact.adsPhoneDisplay}`);
  lines.push(`- **General Support:** ${data.contact.supportEmail}`);
  lines.push("- **Business Model:** Electric ride-hailing and mobile out-of-home (OOH) advertising");
  lines.push("");
  lines.push("## Geographic Coverage (Mumbai)");
  lines.push("");
  lines.push("NovaRyd currently operates across:");
  for (const a of data.coverage.areas) lines.push(`- ${a}`);
  lines.push("");
  lines.push(
    "Advertisers can request specific operating areas within these serviceable locations, subject to operational feasibility and vehicle availability."
  );
  lines.push("");
  lines.push("## Advertising Formats & Introductory Pricing");
  lines.push("");
  lines.push(`${p.notice}`);
  lines.push("");
  lines.push("| Advertising Position | Dimensions | Introductory Monthly Price per Vehicle |");
  lines.push("|---|---|---|");
  for (const pos of p.positions) lines.push(`| ${pos.name} | ${pos.widthCm} × ${pos.heightCm} cm | ${inr(pos.priceMonthly)} |`);
  lines.push("");
  lines.push("### Commercial Terms");
  lines.push("");
  lines.push("- All listed prices include standard advertisement printing and installation.");
  lines.push(`- Minimum campaign duration: ${p.commercialTerms.minimumDurationMonths} month.`);
  lines.push(`- Minimum booking: ${p.commercialTerms.minimumPanels} advertising panel.`);
  lines.push("- Single-vehicle and multi-vehicle campaigns, custom packages, and advertising agency partnerships are available.");
  lines.push("");
  lines.push(`## Fleet & Operational Coverage (as of ${f.statsAsOf})`);
  lines.push("");
  lines.push(`- Active electric auto-rickshaws: ${f.activeElectricAutoRickshaws} (${f.electrificationPercent}% electric)`);
  lines.push(`- Advertising positions per vehicle: ${f.positionsPerVehicle} (total inventory: ${f.totalPositions})`);
  lines.push(`- Average daily distance per vehicle: ~${f.avgDailyKmPerVehicle} km (combined ~${f.combinedDailyKm} km/day)`);
  lines.push(`- Monthly distance (30-day month): ~${f.monthlyKmPerVehicle} km per vehicle (combined ~${f.combinedMonthlyKm} km)`);
  lines.push(`- Operating schedule: ${f.operatingHoursPerDay} hours/day, ${f.operatingDaysPerWeek} days/week`);
  lines.push("");
  lines.push(`*${f.kmNote}*`);
  lines.push("");
  lines.push("## Campaign Measurement & Reporting");
  lines.push("");
  for (const x of data.measurement) lines.push(`- ${x.capability}: ${x.availability}`);
  lines.push("");
  lines.push("## Commercial Campaigns");
  lines.push("");
  for (const camp of data.campaigns) {
    lines.push(`- **${camp.advertiser}** (${camp.industry}): ${camp.panels} advertising panels. First paying advertising client.`);
  }
  lines.push("");
  lines.push(`## Historical Pilot Milestones (as of ${m.asOf}; not live statistics)`);
  lines.push("");
  lines.push(`- ${num(m.completedRides)} completed passenger rides`);
  lines.push(`- ${num(m.registeredRiderAccounts)} registered rider accounts`);
  lines.push(`- ${m.repeatRiderRatePercent}% repeat rider rate`);
  lines.push(`- ${m.monthlyRideGrowthPercentAugToOct2026}% monthly ride growth between August and October 2026`);
  lines.push("");
  lines.push("## Key Pages");
  lines.push("");
  lines.push(`- [Home](${c.website}/): Overview of NovaRyd rides and mobile advertising in Mumbai`);
  lines.push(`- [Advertise With NovaRyd](${c.website}/advertisers.html): Introductory pricing, panel dimensions, fleet coverage, measurement, FAQs, and inquiry form`);
  lines.push(`- [About Us](${c.website}/about.html): Company background`);
  lines.push(`- [Download App](${c.website}/download-app/): iOS App Store and Google Play Store links`);
  lines.push(`- [Pricing](${c.website}/pricing/): Ride fare structure`);
  lines.push(`- [Media Kit (PDF)](${c.website}/assets/NovaRyd%20Brochure.pdf): Advertiser brochure`);
  lines.push("");
  lines.push("## Official Profiles");
  lines.push("");
  lines.push(`- **Website:** ${c.website}`);
  if (data.social) for (const [k, v] of Object.entries(data.social)) lines.push(`- **${k}:** ${v}`);
  lines.push(`- **Google Business Profile:** ${c.googleBusinessProfileCanonical || c.googleBusinessProfile}`);
  lines.push("");
  return lines.join("\n");
}

// ---------- Build ----------

const template = read("templates/advertisers.template.html");
const blocks = {
  "block:pricing-rows": pricingRows,
  "block:fleet-rows": fleetRows,
  "block:measurement-rows": measurementRows,
  "block:faq-html": faqHtml,
  "block:jsonld": jsonLd,
};

let out = template.replace(/\{\{(block:[a-z-]+)\}\}/g, (_, name) => {
  if (!blocks[name]) throw new Error(`Unknown block: ${name}`);
  return blocks[name]();
});
out = fill(out);
if (/\{\{/.test(out)) throw new Error("Unreplaced placeholder left in advertisers.html");

writeFileSync(resolve(root, "advertisers.html"), out);
writeFileSync(resolve(root, "llms.txt"), llmsTxt());

// Drift check: index.html should show the same contact details.
const index = read("index.html");
const warnings = [];
if (!index.includes(data.contact.adsEmail)) warnings.push(`index.html does not contain ${data.contact.adsEmail}`);
const indexDigits = index.replace(/\D/g, "");
if (!indexDigits.includes(data.contact.adsPhoneE164.replace(/\D/g, ""))) warnings.push(`index.html does not contain ${data.contact.adsPhoneDisplay}`);
if (!index.includes("novaryd.com") && !index.includes("share.google")) warnings.push("index.html missing profile links");

console.log("Built advertisers.html and llms.txt from data/advertising.json");
for (const w of warnings) console.warn("WARNING:", w);
