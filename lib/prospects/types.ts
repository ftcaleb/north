/** Prospects (12 Dec 2026): businesses we could help. Shared shapes for the finder, site check, scorer and the Desk card. */

export type ProspectStatus =
  | "new"
  | "checked"
  | "shortlisted"
  | "drafted"
  | "sent"
  | "replied"
  | "meeting"
  | "won"
  | "later"
  | "not_fit"
  | "do_not_contact";

export type SignalKind = "site_check" | "no_website" | "tender" | "job_post" | "instagram" | "comment" | "manual" | "search";

/** What the site check found. Every field is a plain fact, so the score's reasons can be shown as they are. */
export type Audit = {
  checkedAt: string;
  url: string; // the address we opened
  finalUrl?: string; // where it ended up after redirects
  reachable: boolean;
  status?: number;
  error?: string;
  https?: boolean;
  loadMs?: number; // our own fetch of the home page, start to last byte
  bytes?: number;
  title?: string;
  description?: boolean;
  viewport?: boolean; // has a mobile viewport tag
  builder?: string; // "Wix", "WordPress", ...
  copyrightYear?: number;
  form?: boolean; // a <form> on the home or contact page
  emails?: string[];
  phones?: string[];
  whatsapp?: string;
  instagram?: string;
  mobileScore?: number; // PageSpeed mobile performance, 0-100
  lcpMs?: number; // PageSpeed largest contentful paint, mobile
  pagespeedError?: string;
  instagramProfile?: { username: string; name?: string; bio?: string; website?: string; followers?: number; posts?: number };
};

export type ProspectRow = {
  id: number;
  name: string;
  domain: string | null;
  website: string;
  email: string;
  phone: string;
  whatsapp: string;
  instagram: string;
  city: string;
  sector: string;
  source: string;
  source_url: string;
  status: ProspectStatus;
  score: number | null;
  reasons: string[];
  audit: Audit | null;
  checked_at: string | null;
  notes: string;
  created_at: string;
  heat?: "" | "hot" | "warm" | "later" | "out";
  last_reply?: string;
  replied_at?: string | null;
  call_attempts?: number;
  updated_at?: string;
  clicks?: number; // pages viewed through our tracked link (added by the list route)
};

/** What the finder (or a paste in the Desk) hands over. */
export type ProspectInput = {
  name?: string;
  website?: string;
  email?: string;
  phone?: string;
  whatsapp?: string;
  instagram?: string;
  city?: string;
  sector?: string;
  source?: string;
  source_url?: string;
  signal?: { kind: SignalKind; detail?: string; url?: string };
};

/** Sectors we go after first (owner, 12 Dec 2026). */
export const TARGET_SECTORS = ["training provider", "estate agent", "logistics", "clinic", "private school"];
