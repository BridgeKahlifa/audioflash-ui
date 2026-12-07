import Image from "next/image";
import Link from "next/link";
import { AndroidButton } from "../components/AndroidButton";
import { AppStoreButton } from "../components/AppStoreButton";
import { BulletList } from "../components/BulletList";
import { DarkModeToggle } from "../components/DarkModeToggle";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "../components/Card";
import { FAQItem } from "../components/FAQItem";
import { SectionHeading } from "../components/SectionHeading";
import { FlashcardMockup } from "../components/phone/FlashcardMockup";
import {
  navLinks,
  heroBullets,
  steps,
  features,
  faqs,
} from "../lib/content";

function LearningProgressChart() {
  return (
    <Card
      className="matrix-panel matrix-scanlines rounded-3xl border border-border bg-card p-6"
      style={{ boxShadow: "0 12px 30px rgba(15, 23, 42, 0.06)" }}
    >
      <CardHeader className="mb-5 px-0 pt-0">
        <CardTitle className="text-sm font-semibold text-foreground">
          Cards learned over time
        </CardTitle>
        <CardDescription className="mt-1 text-xs">
          Steady review compounds into faster recognition.
        </CardDescription>
      </CardHeader>

      <div className="relative h-60 rounded-2xl bg-background pl-16 pr-6 pb-16 pt-4">
        <div className="absolute inset-y-4 left-10 w-px bg-border" />
        <div className="absolute left-10 right-6 bottom-18 h-px bg-border" />

        {[0, 1, 2, 3].map((tick) => (
          <div
            key={tick}
            className="absolute left-10 right-6 h-px border-t border-dashed border-border/80"
            style={{ bottom: `${18 + tick * 14}%` }}
          />
        ))}

        <svg
          viewBox="0 0 320 180"
          className="absolute left-10 right-6 top-4 bottom-18 h-[calc(100%-5.5rem)] w-[calc(100%-4rem)] overflow-visible"
          preserveAspectRatio="none"
          aria-label="Cards learned chart"
        >
          <defs>
            <linearGradient id="learningArea" x1="0%" x2="0%" y1="0%" y2="100%">
              <stop offset="0%" stopColor="rgba(255,107,74,0.24)" />
              <stop offset="100%" stopColor="rgba(255,107,74,0.02)" />
            </linearGradient>
          </defs>
          <path
            d="M 18 150 C 44 146, 58 140, 82 132 C 108 122, 128 112, 152 95 C 180 76, 198 68, 220 54 C 242 40, 264 30, 302 18"
            fill="none"
            stroke="#FF6B4A"
            strokeWidth="6"
            strokeLinecap="round"
          />
          <path
            d="M 18 150 C 44 146, 58 140, 82 132 C 108 122, 128 112, 152 95 C 180 76, 198 68, 220 54 C 242 40, 264 30, 302 18 L 302 170 L 18 170 Z"
            fill="url(#learningArea)"
          />
          {[
            { x: 18, y: 150 },
            { x: 82, y: 132 },
            { x: 152, y: 95 },
            { x: 220, y: 54 },
            { x: 302, y: 18 },
          ].map((point) => (
            <circle
              key={`${point.x}-${point.y}`}
              cx={point.x}
              cy={point.y}
              r="5"
              fill="#FFFFFF"
              stroke="#FF6B4A"
              strokeWidth="3"
            />
          ))}
        </svg>

        <div className="absolute left-[-24px] top-1/2 -translate-y-1/2 -rotate-90 text-[10px] font-medium uppercase tracking-[0.22em] text-muted">
          Cards learned
        </div>

        <div className="absolute bottom-8 left-14 right-10 flex justify-between text-xs text-muted">
          <span>Week 1</span>
          <span>Week 2</span>
          <span>Week 3</span>
          <span>Week 4</span>
        </div>
        <div className="absolute bottom-3 left-1/2 -translate-x-1/2 text-[10px] font-medium uppercase tracking-[0.22em] text-muted">
          Time
        </div>
      </div>
    </Card>
  );
}

export default function HomePage() {
  return (
    <div className="min-h-screen bg-background">
      <nav className="sticky top-0 z-50 border-b border-border bg-background/80 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4 sm:gap-4 sm:px-6">
          <a href="#" className="flex shrink-0 items-center gap-2">
            <Image
              src="/AudioFlashLogo3.png"
              alt="AudioFlash logo"
              width={64}
              height={64}
              className="h-10 w-10 object-contain sm:h-16 sm:w-16"
              priority
            />
            <span className="matrix-text-glow text-base font-semibold tracking-tight text-foreground sm:text-lg">AudioFlash</span>
          </a>
          <div className="hidden items-center gap-6 md:flex">
            {navLinks.map((link) => (
              <a
                key={link.href}
                href={link.href}
                className="text-sm font-medium text-muted transition-colors hover:text-foreground"
              >
                {link.label}
              </a>
            ))}
          </div>
          <div className="flex items-center gap-3">
            <a
              href="#download"
              className="matrix-glow whitespace-nowrap rounded-xl bg-primary px-2 py-2 text-xs font-semibold text-primary-foreground transition-opacity hover:opacity-90 sm:px-4 sm:text-sm"
            >
              Get the App
            </a>
            <DarkModeToggle className="shrink-0" />
          </div>
        </div>
      </nav>

      <section className="mx-auto max-w-6xl px-6 pb-16 pt-12">
        <div className="flex flex-col items-center gap-16 lg:flex-row">
          <div className="flex-1 text-center lg:text-left">
            <div
              className="mb-6 inline-flex items-center gap-2 rounded-full px-4 py-2"
              style={{ backgroundColor: "rgba(242, 100, 69, 0.08)" }}
            >
              <span
                className="text-xs font-medium dark:text-white"
                style={{ color: "#f26445" }}
              >
                Listen first, then speak with audio-first language practice
              </span>
            </div>

            <h1 className="mb-6 text-3xl font-bold leading-tight tracking-tight text-foreground sm:text-4xl md:text-5xl lg:text-6xl">
              Audio Flashcards That Make Language Stick
            </h1>

            <p className="mx-auto mb-6 max-w-xl text-base leading-relaxed text-muted sm:text-lg lg:mx-0">
              You may know the vocabulary, but fast native speech still feels impossible to
              follow. Train your ear to understand real spoken language, not just memorize words.
            </p>

            <div className="mx-auto mb-8 max-w-xl text-left lg:mx-0">
              <BulletList items={heroBullets} />
            </div>

            <div className="flex flex-wrap justify-center gap-3 lg:justify-start">
              <AppStoreButton />
              <AndroidButton />
            </div>
          </div>

          <div className="w-full max-w-[300px] mx-auto lg:flex-shrink-0 lg:w-auto lg:max-w-none">
            <FlashcardMockup />
          </div>
        </div>
      </section>

      <section className="border-y border-border bg-card py-20">
        <div className="mx-auto max-w-3xl px-6 text-center">


          <h2 className="mb-6 text-3xl font-bold leading-tight tracking-tight text-foreground md:text-4xl">
            You Studied the Words... But Still Can't Understand Real Speech
          </h2>

          <p className="text-lg leading-relaxed text-muted">
            You know the words. But when someone speaks quickly, your brain needs a second. Most
            apps are built for tapping and reading. That can help you recognize vocabulary on a
            screen, but real conversations move through sound.
          </p>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-6 py-20">
        <SectionHeading
          title="Why Audio Flashcards Train Real Listening Skill"
          description="Hear the phrase. Understand the meaning without translating in your head."
        />
        <div className="grid items-center gap-10 lg:grid-cols-[1.2fr_0.8fr]">
          <div>
            <p className="mb-5 text-lg leading-relaxed text-muted">
              Two of the most effective learning techniques in cognitive science are active recall
              and spaced repetition. AudioFlash combines both of them by not showing the answer
              until you&apos;ve tried to recall it first and then spacing the reviews to reinforce
              long-term retention.
            </p>
          </div>
          <LearningProgressChart />
        </div>
      </section>

      <section id="how-it-works" className="border-y border-border bg-card py-20">
        <div className="mx-auto max-w-6xl px-6">
          <SectionHeading
            title="How it works"
            description="Choose a language, press play, and build listening recall through short repeated practice."
          />

          <div className="grid gap-6 md:grid-cols-3">
            {steps.map((step) => (
              <div key={step.number} className="matrix-panel relative rounded-3xl border border-border bg-background/60 p-6">
                <div className="mb-4 text-5xl font-bold leading-none text-border">{step.number}</div>
                <h3 className="mb-2 font-semibold text-foreground">{step.title}</h3>
                <p className="text-sm leading-relaxed text-muted">{step.description}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section id="features" className="mx-auto max-w-6xl px-6 py-20">
        <SectionHeading
          title="Features That Build Real Fluency"
          description="AudioFlash combines audio flashcards, spaced repetition, and AI-generated content to build real listening and speaking recall."
        />
        <div className="grid gap-6 md:grid-cols-2">
          {features.map((feature) => (
            <Card
              key={feature.title}
              className="matrix-panel rounded-3xl border border-border bg-card p-8 transition-transform duration-300 hover:-translate-y-1"
              style={{ boxShadow: "0 12px 30px rgba(15,23,42,0.06)" }}
            >
                <CardContent className="px-0 [&:last-child]:pb-0">
                <div className="mb-6 flex h-14 w-14 items-center justify-center rounded-2xl border border-border bg-primary text-base font-semibold text-primary-foreground shadow-[0_8px_20px_rgba(255,107,74,0.22)]">
                  {feature.icon}
                </div>
                <CardTitle className="mb-3 max-w-sm text-2xl font-semibold tracking-tight text-foreground">
                  {feature.title}
                </CardTitle>
                <CardDescription className="max-w-xl text-base leading-relaxed">
                  {feature.description}
                </CardDescription>
              </CardContent>
            </Card>
          ))}
        </div>
      </section>

      <section id="faq" className="border-y border-border bg-card py-20">
        <div className="mx-auto max-w-6xl px-6">
          <SectionHeading title="FAQ" description="" />
          <div className="mx-auto grid max-w-4xl gap-4">
            {faqs.map((faq) => (
              <FAQItem key={faq.question} question={faq.question} answer={faq.answer} />
            ))}
            <FAQItem
              question="How do I get in touch with you?"
              answer={
                <>
                  We&apos;d love to hear from you — whether it&apos;s a bug, a feature idea, or just
                  to say hi. Reach us anytime at{" "}
                  <a
                    href="mailto:support@audioflash.ai" target="_blank" rel="noreferrer"
                    className="text-primary font-medium hover:underline"
                  >
                    support@audioflash.ai
                  </a>{" "}
                  and we&apos;ll get back to you as soon as we can.
                </>
              }
            />
          </div>
        </div>
      </section>

      <section
        id="download"
        className="py-24"
        style={{
          background:
            "linear-gradient(135deg, rgba(255,107,74,0.88) 0%, rgba(255,140,66,0.78) 100%)",
        }}
      >
        <div className="mx-auto max-w-2xl px-6 text-center">
          <h2 className="mb-4 text-4xl font-bold tracking-tight text-white">
            Stop freezing when native speakers talk to you in their language.
          </h2>
          <p className="mb-8 text-lg text-white/80">
            Download AudioFlash free and start training with audio flashcards built for listening
            comprehension, speaking recall, and short daily practice.
          </p>

          <div className="flex flex-wrap justify-center gap-3">
            <AppStoreButton />
            <AndroidButton />
          </div>
        </div>
      </section>

      <footer className="border-t border-border py-8">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-6 sm:flex-row">
          <div className="flex items-center gap-2">
            <Image
              src="/AudioFlashLogo3.png"
              alt="AudioFlash logo"
              width={24}
              height={24}
              className="h-6 w-6 object-contain"
            />
            <span className="text-sm font-semibold text-foreground">AudioFlash</span>
          </div>
          <p className="text-xs text-muted">
            Audio flashcards for language learning, built for listening and speaking recall.
          </p>
          <div className="flex items-center gap-4 text-xs text-muted">
            <Link href="/privacy" className="transition-colors hover:text-foreground">Privacy</Link>
            <Link href="/terms" className="transition-colors hover:text-foreground">Terms</Link>
          </div>
          <a
            href="mailto:support@audioflash.ai" target="_blank" rel="noreferrer"
            className="flex items-center gap-1.5 text-xs text-muted transition-colors hover:text-foreground"
          >
            <svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <rect width="20" height="16" x="2" y="4" rx="2" />
              <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" />
            </svg>
            Contact
          </a>
        </div>
      </footer>
    </div>
  );
}
