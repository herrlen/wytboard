import { env } from "./env";

/** Absolute Adresse auf der App-Domain (z. B. Login aus der Marketing-Seite). */
export const appUrl = (path = "/"): string => new URL(path, env.APP_URL).toString();
/** Absolute Adresse auf der Marketing-Domain (z. B. Rechtstexte aus der App). */
export const marketingUrl = (path = "/"): string => new URL(path, env.MARKETING_URL).toString();
