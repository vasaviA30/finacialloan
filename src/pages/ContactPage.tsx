import React, { useState } from 'react';
import { z } from 'zod';
import { MapPin, Mail, Building } from 'lucide-react';
import { PublicLayout } from '../layouts/PublicLayout';
import { LbrceEmblem } from '../components/TrustLendLogo';
import { Button, Card, InlineAlert, Input, Label, Textarea } from '../components/ui/primitives';

const contactSchema = z.object({
  name: z.string().trim().min(2, 'Enter your full name'),
  email: z.string().trim().email('Enter a valid email address'),
  subject: z.string().trim().min(4, 'Enter a short subject'),
  message: z.string().trim().min(12, 'Please write at least 12 characters'),
});

export function ContactPage() {
  const [form, setForm] = useState({ name: '', email: '', subject: '', message: '' });
  const [error, setError] = useState<string | null>(null);
  const [submittedRef, setSubmittedRef] = useState<string | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const parsed = contactSchema.safeParse(form);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Please check the form fields.');
      return;
    }
    setSubmittedRef(`INQ-${Date.now().toString().slice(-6)}`);
    setForm({ name: '', email: '', subject: '', message: '' });
  };

  return (
    <PublicLayout>
      <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="mb-10 max-w-2xl">
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-[#0F766E]">Contact &amp; Academic Inquiries</p>
          <h1 className="mt-3 font-display text-4xl font-extrabold tracking-tight text-[#0B1D39]">Get in Touch</h1>
          <p className="mt-3 text-base text-slate-600">
            Questions about the TrustLend architecture, dataset, or academic demonstration at LBRCE? Reach out below.
          </p>
        </div>

        <div className="grid gap-8 lg:grid-cols-12">
          <div className="space-y-6 lg:col-span-5">
            <Card className="p-6 space-y-5">
              <LbrceEmblem variant="dark" />
              <div className="border-t border-slate-200 pt-5 space-y-4 text-sm text-slate-700">
                <div className="flex items-start gap-3">
                  <Building className="mt-0.5 h-5 w-5 text-[#0F766E] shrink-0" />
                  <div>
                    <p className="font-semibold text-[#0B1D39]">Department</p>
                    <p>Department of Computer Science and Engineering</p>
                  </div>
                </div>
                <div className="flex items-start gap-3">
                  <MapPin className="mt-0.5 h-5 w-5 text-[#0F766E] shrink-0" />
                  <div>
                    <p className="font-semibold text-[#0B1D39]">Campus Location</p>
                    <p>L.B. Reddy Nagar, Mylavaram, NTR District, Andhra Pradesh, India — 521230</p>
                  </div>
                </div>
                <div className="flex items-start gap-3">
                  <Mail className="mt-0.5 h-5 w-5 text-[#0F766E] shrink-0" />
                  <div>
                    <p className="font-semibold text-[#0B1D39]">Project Coordination</p>
                    <p className="text-slate-600">Authorized demonstration inquiries are handled through the project portal.</p>
                  </div>
                </div>
              </div>
            </Card>
          </div>

          <div className="lg:col-span-7">
            <Card className="p-7">
              <h2 className="font-display text-2xl font-bold text-[#0B1D39]">Send an Inquiry</h2>
              <p className="mt-1 text-sm text-slate-600">
                Note: This form validates your inquiry locally in the browser and displays a reference code; no external
                SMTP mail server is connected in this demo environment.
              </p>

              {submittedRef && (
                <InlineAlert tone="success" title={`Inquiry Recorded Locally (${submittedRef})`} className="mt-5">
                  Thank you for your message. Because no outbound SMTP server is attached in this sandbox, no real email
                  was transmitted—keep reference <strong>{submittedRef}</strong> for your review notes.
                </InlineAlert>
              )}

              {error && (
                <InlineAlert tone="error" className="mt-5">
                  {error}
                </InlineAlert>
              )}

              <form onSubmit={handleSubmit} className="mt-6 space-y-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <Label htmlFor="contact-name">Full Name</Label>
                    <Input
                      id="contact-name"
                      value={form.name}
                      onChange={(e) => setForm({ ...form, name: e.target.value })}
                      placeholder="Your name"
                    />
                  </div>
                  <div>
                    <Label htmlFor="contact-email">Email Address</Label>
                    <Input
                      id="contact-email"
                      type="email"
                      value={form.email}
                      onChange={(e) => setForm({ ...form, email: e.target.value })}
                      placeholder="you@example.edu.in"
                    />
                  </div>
                </div>
                <div>
                  <Label htmlFor="contact-subject">Subject</Label>
                  <Input
                    id="contact-subject"
                    value={form.subject}
                    onChange={(e) => setForm({ ...form, subject: e.target.value })}
                    placeholder="Demo walkthrough, architecture, or evaluation inquiry"
                  />
                </div>
                <div>
                  <Label htmlFor="contact-message">Message</Label>
                  <Textarea
                    id="contact-message"
                    rows={5}
                    value={form.message}
                    onChange={(e) => setForm({ ...form, message: e.target.value })}
                    placeholder="Write your message..."
                  />
                </div>
                <Button type="submit" variant="teal">
                  Submit Inquiry
                </Button>
              </form>
            </Card>
          </div>
        </div>
      </section>
    </PublicLayout>
  );
}
