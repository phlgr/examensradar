import { SITE_URL } from "@/lib/seo";

/**
 * Absolute base for links that leave the page: mails, calendar files, the
 * fallback of the results redirect. APP_URL points a test instance at itself;
 * public SEO tags always use SITE_URL.
 */
export const appUrl = () => process.env.APP_URL || SITE_URL;
