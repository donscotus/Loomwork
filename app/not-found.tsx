import Link from "next/link";
export default function NotFound() { return <main className="auth"><div><h1>This page does not exist</h1><p>The link is wrong, or someone removed the page.</p><Link className="btn" href="/">Go home</Link></div></main>; }
