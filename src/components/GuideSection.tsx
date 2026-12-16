import React from 'react'

export const GuideSection: React.FC = () => {
  return (
    <section className="guide-section" aria-label="About DrawGPT">
      <div className="guide-grid">
        <article className="guide-card">
          <h3>How text turns into live handwriting</h3>
          <p>
            Unlike static handwriting fonts that stamp identical letters every time, DrawGPT runs a local
            neural stroke transformer inside your browser using WebAssembly. Every word is predicted stroke
            by stroke, connecting letters naturally and keeping a consistent hand across whole paragraphs.
          </p>
        </article>

        <article className="guide-card">
          <h3>Drag, drop, and draw on stationery</h3>
          <p>
            Drag a Date, Greeting, Paragraph, Signature, or AI Pen Drawing card from the left panel directly
            onto any spot on the page. Choose from five paper templates—Cream Cotton, Clean White, Lined
            Notebook, Vintage Parchment, or Postcard Airmail—and export clean PNG, PDF, or plotter-ready SVG
            files.
          </p>
        </article>

        <article className="guide-card">
          <h3>Train and plug in your own DrawGPT weights</h3>
          <p>
            Because the engine runs locally from quantized <code>.npz</code> files, you can fine-tune your
            own handwriting styles or custom doodles using the included Colab notebook, hot-swap the packed{' '}
            <code>.npz</code> right in the Models menu, or replace <code>public/models/sketch.npz</code>{' '}
            and <code>public/models/hand.npz</code> before hosting.
          </p>
        </article>
      </div>
      <p className="guide-credits">
        Open credits: built on{' '}
        <a href="https://github.com/greydanus/pengpt" target="_blank" rel="noreferrer">
          PenGPT
        </a>{' '}
        (Apache 2.0), fine-tuned with{' '}
        <a href="https://github.com/googlecreativelab/quickdraw-dataset" target="_blank" rel="noreferrer">
          Google Quick, Draw!
        </a>{' '}
        (CC BY 4.0),{' '}
        <a href="https://huggingface.co/black-forest-labs/FLUX.1-schnell" target="_blank" rel="noreferrer">
          FLUX.1-schnell
        </a>{' '}
        (Apache 2.0),{' '}
        <a href="https://github.com/tabler/tabler-icons" target="_blank" rel="noreferrer">
          Tabler Icons
        </a>{' '}
        (MIT), and{' '}
        <a href="https://lucide.dev" target="_blank" rel="noreferrer">
          Lucide
        </a>{' '}
        (ISC). All text and drawings stay 100% private in your browser.
      </p>
    </section>
  )
}
