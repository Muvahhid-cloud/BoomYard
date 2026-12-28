'use client';
import dynamic from 'next/dynamic';

const Loading = () => (
  <main className="loading">
    <h1>Building the yard</h1>
  </main>
);

/** The game only runs in a browser, so the server sends the loading words and the browser fetches the rest. */
export const MatchLoader = dynamic(() => import('./match-screen').then((file) => file.MatchScreen), {
  ssr: false,
  loading: Loading,
});
