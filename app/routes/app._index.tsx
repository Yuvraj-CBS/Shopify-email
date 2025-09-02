/**
 * References:
 * - Polaris components https://polaris.shopify.com/components
 * - App Bridge Resource Picker https://shopify.dev/docs/api/app-bridge-library/reference/resourcepicker
 * - Remix actions and fetcher https://remix.run/docs/en/main/route/action
 * - Zod validation https://zod.dev/
 */
import { useCallback, useEffect, useMemo, useState, useRef } from "react";
import type { ActionFunctionArgs, LoaderFunctionArgs } from "@remix-run/node";
import { json } from "@remix-run/node";
import { useFetcher, useNavigate } from "@remix-run/react";
import { Page, Card, BlockStack, Text, TextField, Button, InlineStack, Select, InlineGrid, PageActions, Banner } from "@shopify/polaris";
import { useAppBridge } from "@shopify/app-bridge-react";
import { authenticate } from "../shopify.server";
import { EmailGeneratorService } from "../services/email-generator.server";
import { CSVExportService } from "../services/csv-export.server";
import prisma from "../db.server";
import { z } from "zod";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  const myshop = session?.shop ?? "";

  // Get or create store
  let store = await prisma.store.findUnique({ where: { myshopifyUrl: myshop } });
  if (!store) {
    store = await prisma.store.create({
      data: { myshopifyUrl: myshop, ownerName: "", contactEmail: "" },
    });
  }

  return json({ store });
};

const PayloadSchema = z.object({
  title: z.string().trim().min(1, "Enter a title"),
  month: z.string().trim().min(1, "Select month"),
  collectionId: z.string().min(1, "Select a collection"),
  frequency: z
    .string()
    .transform((v) => v.trim())
    .refine((v) => v !== "", { message: "Required" })
    .refine((v) => /^\d+$/.test(v), { message: "Must be an integer" })
    .transform((v) => parseInt(v, 10))
    .refine((n) => Number.isInteger(n) && n >= 1 && n <= 7, {
      message: "Enter a number between 1 and 7",
    }),
});

export const action = async ({ request }: ActionFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  const myshop = session?.shop ?? "";

  // Get or create store
  let store = await prisma.store.findUnique({ where: { myshopifyUrl: myshop } });
  if (!store) {
    store = await prisma.store.create({
      data: { myshopifyUrl: myshop, ownerName: "", contactEmail: "" },
    });
  }

  const formData = await request.formData();
  const raw = {
    title: String(formData.get("title") ?? ""),
    month: String(formData.get("month") ?? ""),
    collectionId: String(formData.get("collectionId") ?? ""),
    frequency: String(formData.get("frequency") ?? ""),
  };
  
  const parsed = PayloadSchema.safeParse(raw);
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const path = issue.path[0] as string;
      fieldErrors[path] = issue.message;
    }
    return json({ ok: false, errors: fieldErrors }, { status: 400 });
  }

  const { title, month, collectionId, frequency } = parsed.data;

  try {
    // Create generation request in database
    const generationRequest = await prisma.generationRequest.create({
      data: {
        storeId: store.id,
        title,
        month,
        collection: collectionId,
        frequencyPerWeek: frequency,
        status: "PROCESSING",
      },
    });

    // Process email generation in background using setTimeout
    // This ensures the response is sent immediately while processing continues
    setTimeout(async () => {
      try {
        console.log(`Starting background email generation for request ${generationRequest.id}`);
        
        const emailGenerator = new EmailGeneratorService();
        const result = await emailGenerator.generateEmailPlan({
          title,
          month,
          collectionId,
          frequencyPerWeek: frequency,
          storeId: store.id,
          session,
        });

        if (!result.success) {
          console.error(`Email generation failed for request ${generationRequest.id}:`, result.errors);
          await prisma.generationRequest.update({
            where: { id: generationRequest.id },
            data: { status: "FAILED" },
          });
          return;
        }

        console.log(`Email generation successful for request ${generationRequest.id}, saving ${result.plans!.length} plans`);

        // Save generated results to database
        await Promise.all(
          result.plans!.map(plan => 
            prisma.generationResult.create({
              data: {
                requestId: generationRequest.id,
                subject: plan.subject,
                body: plan.body,
                displayText: plan.displayText,
                productTitle: plan.heroProduct.title,
                productImageUrl: plan.heroProduct.image,
                productLink: plan.heroProduct.url,
                ctaButton: plan.ctaButton,
                stock: plan.heroProduct.stock,
                sendDate: plan.sendDate,
              },
            })
          )
        );

        // Update request status to completed
        await prisma.generationRequest.update({
          where: { id: generationRequest.id },
          data: { status: "COMPLETED" },
        });
        
        console.log(`Email generation completed successfully for request ${generationRequest.id}`);
      } catch (error) {
        console.error(`Background processing failed for request ${generationRequest.id}:`, error);
        await prisma.generationRequest.update({
          where: { id: generationRequest.id },
          data: { status: "FAILED" },
        });
      }
    }, 0);

    // Return immediately with success - generation will happen in background
    return json({ 
      ok: true, 
      requestId: generationRequest.id,
      message: "Plan being generated",
    });

  } catch (error) {
    console.error("Email generation error:", error);
    return json({ 
      ok: false, 
      errors: { generation: "Failed to create generation request. Please try again." },
    }, { status: 500 });
  }
};

export default function Index() {
  const fetcher = useFetcher<typeof action>();
  const app = useAppBridge();
  const navigate = useNavigate();

  const [title, setTitle] = useState<string>("");
  const [month, setMonth] = useState<string>("");
  const [collectionId, setCollectionId] = useState<string>("");
  const [collectionTitle, setCollectionTitle] = useState<string>("");
  const [frequency, setFrequency] = useState<string>("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [success, setSuccess] = useState<{ message: string; planCount?: number } | null>(null);

  // Picker now uses the simplified App Bridge resourcePicker API

  // Hydrate from localStorage on client
  useEffect(() => {
    if (typeof window === "undefined") return;
    const s = window.localStorage.getItem("home.settings");
    if (s) {
      try {
        const parsed = JSON.parse(s) as { title?: string; month?: string; collectionId?: string; collectionTitle?: string; frequency?: string };
        setTitle(parsed.title ?? "");
        setMonth(parsed.month ?? "");
        setCollectionId(parsed.collectionId ?? "");
        setCollectionTitle(parsed.collectionTitle ?? "");
        setFrequency(parsed.frequency ?? "");
      } catch {}
    }
  }, []);

  // Persist to localStorage when fields change
  useEffect(() => {
    if (typeof window === "undefined") return;
    const data = JSON.stringify({ title, month, collectionId, collectionTitle, frequency });
    window.localStorage.setItem("home.settings", data);
  }, [title, month, collectionId, collectionTitle, frequency]);

  const pickCollection = useCallback(async () => {
    try {
      // Ref: App Bridge resourcePicker API
      const selected = await (app as any).resourcePicker({
        type: "collection",
        multiple: false,
        selectionIds: collectionId ? [{ id: collectionId }] : [],
      });
      if (selected && Array.isArray(selected) && selected[0]) {
        const sel = selected[0] as any;
        setCollectionId(sel.id);
        setCollectionTitle(sel.title || sel.handle || "Collection");
      }
    } catch (err) {
      // swallow picker cancel
    }
  }, [app, collectionId]);

  const onFrequencyChange = useCallback((v: string) => {
    setFrequency(v);
    setErrors(prev => {
      const newErrors = { ...prev };
      delete newErrors.frequency;
      return newErrors;
    });
  }, []);

  const onTitleChange = useCallback((v: string) => {
    setTitle(v);
    setErrors(prev => {
      const newErrors = { ...prev };
      delete newErrors.title;
      return newErrors;
    });
  }, []);

  const onMonthChange = useCallback((v: string) => {
    setMonth(v);
    setErrors(prev => {
      const newErrors = { ...prev };
      delete newErrors.month;
      return newErrors;
    });
  }, []);

  const onSubmit = useCallback((e: React.FormEvent<HTMLFormElement>) => {
    const raw = { title, month, collectionId, frequency };
    const parsed = PayloadSchema.safeParse(raw);
    if (!parsed.success) {
      e.preventDefault();
      const fieldErrors: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const path = issue.path[0] as string;
        fieldErrors[path] = issue.message;
      }
      setErrors(fieldErrors);
    }
  }, [title, month, collectionId, frequency]);

  const loading = fetcher.state === "submitting";

  useEffect(() => {
    if (fetcher.data) {
      if ((fetcher.data as any).ok) {
        const data = fetcher.data as any;
        
        // Show toast and redirect
        (app as any).toast.show(data.message || "Plan being generated", { duration: 5000 });
        
        // Clear form
        setTitle("");
        setMonth("");
        setCollectionId("");
        setCollectionTitle("");
        setFrequency("");
        setErrors({});
        if (typeof window !== "undefined") window.localStorage.removeItem("home.settings");
        
        // Redirect to generated email plans page
        navigate("/app/generated-email-plans");
      } else {
        const data = fetcher.data as any;
        if (data.errors) {
          setErrors(data.errors);
          const errorMessage = data.errors.generation || Object.values(data.errors)[0] || "Generation failed";
          (app as any).toast.show(errorMessage, { duration: 5000, isError: true });
        }
      }
    }
  }, [fetcher.data, app, navigate]);

  const downloadCSV = useCallback((csvUrl: string) => {
    const link = document.createElement('a');
    link.href = csvUrl;
    link.download = csvUrl.split('/').pop() || 'email-plan.csv';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }, []);

  return (
    <Page title="Email planning tool">
      <fetcher.Form method="post" onSubmit={onSubmit} noValidate>
        <BlockStack gap="400">
          {success && (
            <Banner
              title="Email plan generated successfully!"
              tone="success"
              onDismiss={() => setSuccess(null)}
            >
              <p>{success.message}</p>
            </Banner>
          )}

          <Card>
            <BlockStack gap="200">
              <Text as="h2" variant="headingMd">Plan title</Text>
              <TextField 
                label="Title" 
                value={title} 
                onChange={onTitleChange} 
                autoComplete="off" 
                name="title" 
                error={errors.title}
              />
            </BlockStack>
          </Card>

          <Card>
            <BlockStack gap="200">
              <Text as="h2" variant="headingMd">Plan details</Text>
              <InlineGrid columns={{ xs: 1, md: 2 }} gap="200">
                <Select
                  label="Month"
                  name="month"
                  options={[
                    { label: "January", value: "January" },
                    { label: "February", value: "February" },
                    { label: "March", value: "March" },
                    { label: "April", value: "April" },
                    { label: "May", value: "May" },
                    { label: "June", value: "June" },
                    { label: "July", value: "July" },
                    { label: "August", value: "August" },
                    { label: "September", value: "September" },
                    { label: "October", value: "October" },
                    { label: "November", value: "November" },
                    { label: "December", value: "December" },
                  ]}
                  value={month}
                  onChange={onMonthChange}
                  error={errors.month}
                />
                <InlineStack gap="200" align="start">
                  <div>
                    <Text variant="bodyMd" as="p">Collection</Text>
                    <div>
                      <Button onClick={pickCollection} accessibilityLabel="Select a collection">
                        {collectionTitle || "Choose collection"}
                      </Button>
                      <input type="hidden" name="collectionId" value={collectionId} />
                    </div>
                    {errors.collectionId && (
                      <Text variant="bodySm" tone="critical" as="p">
                        {errors.collectionId}
                      </Text>
                    )}
                  </div>
                </InlineStack>
              </InlineGrid>

              <TextField
                type="number"
                inputMode="numeric"
                label="Email frequency (per week)"
                value={frequency}
                onChange={onFrequencyChange}
                placeholder="e.g., 3"
                min={1}
                max={7}
                autoComplete="off"
                error={errors.frequency}
                name="frequency"
                onBlur={() => {
                  const parsed = PayloadSchema.safeParse({ title: title || "t", month: month || "m", collectionId: collectionId || "c", frequency });
                  if (!parsed.success) {
                    const fieldErrors: Record<string, string> = {};
                    for (const issue of parsed.error.issues) {
                      const path = issue.path[0] as string;
                      fieldErrors[path] = issue.message;
                    }
                    setErrors(fieldErrors);
                  } else {
                    setErrors({});
                  }
                }}
              />
            </BlockStack>
          </Card>

          <PageActions
            primaryAction={{ content: "Generate", onAction: () => (document.querySelector('form') as HTMLFormElement)?.requestSubmit(), loading }}
            secondaryActions={[{
              content: "Discard",
              onAction: () => {
                setTitle("");
                setMonth("");
                setCollectionId("");
                setCollectionTitle("");
                setFrequency("");
                setErrors({});
                setSuccess(null);
                if (typeof window !== "undefined") window.localStorage.removeItem("home.settings");
              },
            }]}
          />
        </BlockStack>
      </fetcher.Form>

      {/* App Bridge ResourcePicker uses app.resourcePicker when clicking the button */}
    </Page>
  );
}
