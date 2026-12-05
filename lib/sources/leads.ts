import { failed, needsSetup, type Source } from "./types";

/**
 * Enquiries from the lead sheet, through its Apps Script web app (the same one the site posts briefs to).
 * Needs the "list" action in Code.gs (docs/leads/Code.gs in the-studio, 5 Dec 2026 version) deployed as a new version.
 * Only what the Desk shows is returned: no email addresses or phone numbers.
 */
export type Lead = {
  ref: string;
  received: string;
  initials: string;
  organisation: string;
  need: string;
  budget: string;
  source: string;
  campaign: string;
  status: string;
};

export async function getLeads(): Promise<Source<Lead[]>> {
  const url = process.env.LEADS_WEBHOOK_URL;
  const secret = process.env.LEADS_WEBHOOK_SECRET;
  if (!url || !secret) return needsSetup("Add LEADS_WEBHOOK_URL and LEADS_WEBHOOK_SECRET (the same values as the-studio's Vercel project), then redeploy.");
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ secret, action: "list", limit: 50 }),
      redirect: "follow",
      next: { revalidate: 60 },
    });
    const text = await res.text();
    let json: any;
    try {
      json = JSON.parse(text);
    } catch {
      throw new Error("the sheet's script didn't answer with data");
    }
    if (!json.ok || !Array.isArray(json.leads)) {
      return needsSetup(
        "The lead sheet's script doesn't have the Desk's \"list\" action yet. Paste the new docs/leads/Code.gs into the sheet's Apps Script, then Deploy > Manage deployments > edit > New version > Deploy.",
      );
    }
    return { status: "live", data: json.leads as Lead[], updatedAt: Date.now() };
  } catch (e) {
    return failed(e, "Lead sheet");
  }
}
