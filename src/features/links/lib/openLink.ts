import * as WebBrowser from 'expo-web-browser';
import { Linking } from 'react-native';

/**
 * Opens a link from a post in the in-app browser (Safari View Controller / Chrome Custom Tabs), so
 * people stay in Grow365 (the human's request, 2026-12-15). Only http(s): anything else in a post
 * is just text.
 */
export function openLink(url: string): void {
  if (!/^https?:\/\//i.test(url)) return;
  WebBrowser.openBrowserAsync(url).catch(() => {
    void Linking.openURL(url).catch(() => undefined);
  });
}

/** For an app that owns the link (YouTube): its app if installed, else the browser. */
export function openOutside(url: string): void {
  if (!/^https?:\/\//i.test(url)) return;
  void Linking.openURL(url).catch(() => openLink(url));
}

/** "example.org/news/easter" for a link shown in text: no scheme or www, long ones cut. */
export function displayLink(url: string, max = 42): string {
  const short = url
    .replace(/^https?:\/\//i, '')
    .replace(/^www\./i, '')
    .replace(/\/$/, '');
  const chars = Array.from(short);
  return chars.length <= max ? short : `${chars.slice(0, max - 1).join('')}…`;
}

/** The link's site, for labels: "example.org". */
export function linkHost(url: string): string {
  const host = /^https?:\/\/([^/?#:]+)/i.exec(url)?.[1] ?? url;
  return host.replace(/^www\./i, '').toLowerCase();
}
