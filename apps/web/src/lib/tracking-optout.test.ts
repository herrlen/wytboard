import { describe, expect, it } from "vitest";
import {
  browserSignal,
  hasOptOut,
  headerSignal,
  optOutCookie,
  OPTOUT_MAX_AGE,
} from "./tracking-optout";

describe("tracking-optout", () => {
  it("erkennt nur wyt_optout=1", () => {
    expect(hasOptOut("wyt_optout=1")).toBe(true);
    expect(hasOptOut("wytboard_lang=en; wyt_optout=1; x=y")).toBe(true);
    expect(hasOptOut("wyt_optout=0")).toBe(false);
    expect(hasOptOut("xwyt_optout=1")).toBe(false);
    expect(hasOptOut("")).toBe(false);
    expect(hasOptOut(null)).toBe(false);
  });

  it("Do Not Track und Global Privacy Control aus Headern und Browser", () => {
    expect(headerSignal(new Headers({ DNT: "1" }))).toBe(true);
    expect(headerSignal(new Headers({ "Sec-GPC": "1" }))).toBe(true);
    expect(headerSignal(new Headers({ DNT: "0" }))).toBe(false);
    expect(headerSignal(new Headers())).toBe(false);
    expect(browserSignal({ doNotTrack: "1" })).toBe(true);
    expect(browserSignal({ globalPrivacyControl: true })).toBe(true);
    expect(browserSignal({ doNotTrack: null }, { doNotTrack: "1" })).toBe(true);
    expect(browserSignal({ doNotTrack: "unspecified", globalPrivacyControl: false })).toBe(false);
    expect(browserSignal(undefined)).toBe(false);
  });

  it("Cookie-Zeile für beide Hosts, löschen mit Max-Age=0", () => {
    expect(optOutCookie(true, { domain: "wytboard.com", secure: true })).toBe(
      `wyt_optout=1; Path=/; Max-Age=${OPTOUT_MAX_AGE}; SameSite=Lax; Domain=wytboard.com; Secure`,
    );
    expect(optOutCookie(false, { secure: false })).toBe(
      "wyt_optout=; Path=/; Max-Age=0; SameSite=Lax",
    );
  });
});
