import React from 'react';
import { EXTENSION_URL } from '../config';

// One plain line under the tool, shown only once the extension can actually be installed.
export default function ExtensionCTA() {
  if (!EXTENSION_URL) return null;
  return (
    <p className="text-center text-base text-[var(--fg-muted)]">
      On a video right now?{' '}
      <a href={EXTENSION_URL} target="_blank" rel="noopener noreferrer" className="text-[var(--brand)] font-semibold hover:underline">
        The Chrome extension does it in one click.
      </a>
    </p>
  );
}
