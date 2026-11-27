import Link from "next/link";

export const metadata = { title: "Privacy - ControlPlane.ai" };

export default function PrivacyPage() {
  return (
    <main className="min-h-screen px-6 py-12 lg:px-16 lg:py-20">
      <div className="max-w-[64ch]">
        <p className="display text-sm text-muted">ControlPlane.ai</p>
        <h1 className="display text-3xl lg:text-4xl font-semibold mt-3">Privacy</h1>
        <p className="text-muted mt-2 text-sm">Last updated 27 November 2026</p>

        <div className="mt-8 space-y-5 leading-relaxed">
          <p>
            ControlPlane.ai is a personal portfolio project that demonstrates an audited question-answering
            pipeline. It is not a commercial service.
          </p>
          <p>
            <strong>What we store.</strong> When you sign in with Google we keep your e-mail address and name.
            When you sign in with an e-mail code we keep your e-mail address. We store the questions you ask,
            the answers you receive and the audit results, so that your conversation history is available to
            you the next time you sign in. Nothing is shared between accounts.
          </p>
          <p>
            <strong>What we do not do.</strong> We do not sell or share your data, run advertising, or use
            your questions to train models. Google sign-in only asks for your basic profile (name, e-mail,
            picture); we never see your Google password.
          </p>
          <p>
            <strong>Third parties.</strong> Questions are sent to language-model providers (Groq) to generate
            answers. Data is stored in a Postgres database hosted by Neon. The website is hosted by Vercel and
            the pipeline by Hugging Face.
          </p>
          <p>
            <strong>Deleting your data.</strong> You can delete any conversation from the sidebar. To delete
            your account entirely, e-mail the address shown on the sign-in page of the project and it will be
            removed within a few days.
          </p>
        </div>

        <p className="mt-10">
          <Link href="/login" className="text-accent underline underline-offset-4">
            Back to sign-in
          </Link>
        </p>
      </div>
    </main>
  );
}
