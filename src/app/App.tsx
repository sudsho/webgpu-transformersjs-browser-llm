import { useState } from 'react';

export function App() {
  const [ready] = useState(false);
  return (
    <main style={{ fontFamily: 'system-ui, sans-serif', padding: 16 }}>
      <h1>Browser LLM Q&amp;A</h1>
      <p>Local only. Nothing leaves your tab.</p>
      <p>ready: {String(ready)}</p>
    </main>
  );
}
