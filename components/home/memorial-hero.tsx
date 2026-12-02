import Link from "next/link";
import { MemorialTribute } from "./memorial-tribute";
import { withBasePath } from "@/lib/base-path";

export function MemorialHero() {
  return (
    <section className="memorial-hero" aria-labelledby="memorial-name">
      <div className="memorial-portrait">
        {/* The supplied photograph is presented without modifying the image. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={withBasePath("/images/memorial/warren-buffett.webp")} alt="Warren Buffett" fetchPriority="high" />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className="memorial-signature" src={withBasePath("/images/memorial/warren-buffett-signature.svg")} alt="" />
      </div>
      <div className="memorial-copy">
        <div className="memorial-eyebrow"><span>IN MEMORY OF</span><span aria-hidden="true" /></div>
        <h1 id="memorial-name">Warren E. Buffett</h1>
        <p className="memorial-years">1930 – 2026</p>
        <blockquote>“Kindness is costless but also priceless.”</blockquote>
        <a className="memorial-source" href="https://www.berkshirehathaway.com/news/nov1025.pdf#page=7">Warren Buffett · November 10, 2025</a>
        <div className="memorial-rule" aria-hidden="true" />
        <div className="memorial-tribute">
          <p>The investor, the builder, the teacher.</p>
          <p>Through his letters and a lifetime of example, he taught generations to look beyond the price of things and consider their worth.</p>
        </div>
        <a className="memorial-remember" href="https://www.berkshirehathaway.com/news/dec0126.pdf">Remembering Warren ↗</a>
        <MemorialTribute />
        <div className="memorial-actions">
          <Link href="/season1/my-team/#world-office" className="memorial-button memorial-button-primary">Enter World <span aria-hidden="true">→</span></Link>
          <Link href="/season1/" className="memorial-button memorial-button-secondary">Join Season 1</Link>
        </div>
      </div>
      <div className="memorial-footer"><span>ECONMIND LEAGUE</span><span aria-hidden="true" /><span>2 DECEMBER 2026</span></div>
    </section>
  );
}
