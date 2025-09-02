/**
 * References:
 * - Polaris components https://polaris.shopify.com/components
 * - Remix loaders/actions https://remix.run/docs/en/main/route/route-files
 * - Zod validation https://zod.dev/
 */
import type { MetaFunction, LoaderFunctionArgs, ActionFunctionArgs } from "@remix-run/node";
import { json } from "@remix-run/node";
import { useCallback, useMemo, useState, useEffect, useRef } from "react";
import { useLoaderData, useSubmit, useActionData, useNavigation } from "@remix-run/react";
import {
  Page,
  BlockStack,
  Card,
  Text,
  TextField,
  InlineStack,
  Select,
  InlineGrid,
  PageActions,
  Box,
} from "@shopify/polaris";
import { z } from "zod";
import prisma from "../db.server";
import { authenticate, sessionStorage } from "../shopify.server";
import { useAppBridge } from "@shopify/app-bridge-react";

export const meta: MetaFunction = () => [{ title: "Settings" }];

const SettingsSchema = z.object({
  // Store details
  storeName: z.string().trim().optional(),
  contactEmail: z.string().email().optional().or(z.literal("").transform(() => undefined)),
  contactPhone: z.string().trim().optional().or(z.literal("").transform(() => undefined)),
  industry: z.string().trim().optional(),
  brandWebsite: z.string().trim().optional().or(z.literal("").transform(() => undefined)),
  // Content prefs
  brandVoice: z.string().trim().optional().or(z.literal("").transform(() => undefined)),
  ownerName: z.string().trim().optional().or(z.literal("").transform(() => undefined)),
  brandName: z.string().trim().optional().or(z.literal("").transform(() => undefined)),
  includeWords: z.string().trim().optional().or(z.literal("").transform(() => undefined)),
  excludeWords: z.string().trim().optional().or(z.literal("").transform(() => undefined)),
  lengthPreset: z.string().trim().optional().or(z.literal("").transform(() => undefined)),
  customInstructions: z.string().trim().optional().or(z.literal("").transform(() => undefined)),
});

export async function loader({ request }: LoaderFunctionArgs) {
  const { session } = await authenticate.admin(request);
  const myshop = session?.shop ?? "";

  let store = await prisma.store.findUnique({ where: { myshopifyUrl: myshop } });
  if (!store) {
    store = await prisma.store.create({
      data: { myshopifyUrl: myshop, ownerName: "", contactEmail: "" },
    });
  }
  const settings = await prisma.storeSettings.findUnique({ where: { storeId: store.id } });

  return json({ store, settings });
}

export async function action({ request }: ActionFunctionArgs) {
  const { session } = await authenticate.admin(request);
  const myshop = session?.shop ?? "";
  let store = await prisma.store.findUnique({ where: { myshopifyUrl: myshop } });
  if (!store) {
    store = await prisma.store.create({ data: { myshopifyUrl: myshop, ownerName: "", contactEmail: "" } });
  }
  const form = await request.formData();
  const action = form.get("action");
  
  if (action === "discard") {
    return json({ ok: true, action: "discard" });
  }

  const raw = Object.fromEntries(form.entries()) as Record<string, string>;
  const parsed = SettingsSchema.safeParse(raw);
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      fieldErrors[String(issue.path[0])] = issue.message;
    }
    return json({ ok: false, errors: fieldErrors }, { status: 400 });
  }
  const data = parsed.data;

  await prisma.store.update({
    where: { id: store.id },
    data: {
      storeName: data.storeName ?? store.storeName,
      ownerName: data.ownerName ?? store.ownerName,
      contactEmail: data.contactEmail ?? store.contactEmail,
      contactPhone: data.contactPhone ?? store.contactPhone,
      primaryDomain: data.brandWebsite ?? store.primaryDomain,
    },
  });

  await prisma.storeSettings.upsert({
    where: { storeId: store.id },
    update: {
      brandVoice: data.brandVoice,
      brandName: data.brandName,
      ownerName: data.ownerName,
      includeWords: data.includeWords,
      excludeWords: data.excludeWords,
      defaultLength: data.lengthPreset,
      customInstructions: data.customInstructions,
    },
    create: {
      storeId: store.id,
      brandVoice: data.brandVoice,
      brandName: data.brandName,
      ownerName: data.ownerName,
      includeWords: data.includeWords,
      excludeWords: data.excludeWords,
      defaultLength: data.lengthPreset,
      customInstructions: data.customInstructions,
    },
  });

  return json({ ok: true, action: "save" });
}

export default function SettingsRoute() {
  const { store, settings } = useLoaderData<typeof loader>();
  const actionData = useActionData<typeof action>();
  const navigation = useNavigation();
  const submit = useSubmit();
  const app = useAppBridge();

  // Loading states
  const isSubmitting = navigation.state === "submitting";
  const isDiscarding = navigation.state === "submitting" && navigation.formData?.get("action") === "discard";

  // Store details state
  const [storeName, setStoreName] = useState<string>("");
  const [contactEmail, setContactEmail] = useState<string>("");
  const [contactPhone, setContactPhone] = useState<string>("");
  const [industry, setIndustry] = useState<string>("general");
  const [brandWebsite, setBrandWebsite] = useState<string>("");
  const myshopifyUrl = useMemo<string>(() => store?.myshopifyUrl ?? "your-store.myshopify.com", [store?.myshopifyUrl]);

  // Content preferences state
  const [brandVoice, setBrandVoice] = useState<string>("");
  const [ownerName, setOwnerName] = useState<string>("");
  const [brandName, setBrandName] = useState<string>("");
  const [includeWords, setIncludeWords] = useState<string>("");
  const [excludeWords, setExcludeWords] = useState<string>("");
  const [lengthPreset, setLengthPreset] = useState<string>("medium");
  const [customInstructions, setCustomInstructions] = useState<string>("");

  // Dirty tracking
  const [isDirty, setIsDirty] = useState<boolean>(false);

  const markDirty = useCallback(() => setIsDirty(true), []);

  // Wire markDirty to all setters
  const onStoreName = useCallback((v: string) => { setStoreName(v); markDirty(); }, [markDirty]);
  const onContactEmail = useCallback((v: string) => { setContactEmail(v); markDirty(); }, [markDirty]);
  const onContactPhone = useCallback((v: string) => { setContactPhone(v); markDirty(); }, [markDirty]);
  const onIndustry = useCallback((v: string) => { setIndustry(v); markDirty(); }, [markDirty]);
  const onBrandWebsite = useCallback((v: string) => { setBrandWebsite(v); markDirty(); }, [markDirty]);
  const onBrandVoice = useCallback((v: string) => { setBrandVoice(v); markDirty(); }, [markDirty]);
  const onOwnerName = useCallback((v: string) => { setOwnerName(v); markDirty(); }, [markDirty]);
  const onBrandName = useCallback((v: string) => { setBrandName(v); markDirty(); }, [markDirty]);
  const onIncludeWords = useCallback((v: string) => { setIncludeWords(v); markDirty(); }, [markDirty]);
  const onExcludeWords = useCallback((v: string) => { setExcludeWords(v); markDirty(); }, [markDirty]);
  const onLengthPreset = useCallback((v: string) => { setLengthPreset(v); markDirty(); }, [markDirty]);
  const onCustomInstructions = useCallback((v: string) => { setCustomInstructions(v); markDirty(); }, [markDirty]);

  const industryOptions = useMemo(
    () => [
      { label: "General", value: "general" },
      { label: "Fashion & Apparel", value: "fashion" },
      { label: "Beauty & Personal Care", value: "beauty" },
      { label: "Electronics", value: "electronics" },
      { label: "Home & Garden", value: "home" },
      { label: "Health & Wellness", value: "health" },
    ],
    []
  );

  const lengthOptions = useMemo(
    () => [
      { label: "Short", value: "short" },
      { label: "Medium", value: "medium" },
      { label: "Long", value: "long" },
    ],
    []
  );

  // hydrate from loader
  useEffect(() => {
    setStoreName(store?.storeName ?? ""); // Use store.storeName as store name
    setContactEmail(store?.contactEmail ?? "");
    setContactPhone(store?.contactPhone ?? "");
    setBrandWebsite(store?.primaryDomain ?? "");
    setOwnerName(settings?.ownerName ?? "");
    setBrandName(settings?.brandName ?? "");
    setBrandVoice(settings?.brandVoice ?? "");
    setIncludeWords(settings?.includeWords ?? "");
    setExcludeWords(settings?.excludeWords ?? "");
    setLengthPreset(settings?.defaultLength ?? "medium");
    setCustomInstructions(settings?.customInstructions ?? "");
  }, [store, settings]);

  const handleSaveAll = useCallback(() => {
    const fd = new FormData();
    fd.set("storeName", storeName);
    fd.set("contactEmail", contactEmail);
    fd.set("contactPhone", contactPhone);
    fd.set("industry", industry);
    fd.set("brandWebsite", brandWebsite);
    fd.set("brandVoice", brandVoice);
    fd.set("ownerName", ownerName);
    fd.set("brandName", brandName);
    fd.set("includeWords", includeWords);
    fd.set("excludeWords", excludeWords);
    fd.set("lengthPreset", lengthPreset);
    fd.set("customInstructions", customInstructions);
    submit(fd, { method: "POST" });
  }, [
    storeName,
    contactEmail,
    contactPhone,
    industry,
    brandWebsite,
    brandVoice,
    ownerName,
    brandName,
    includeWords,
    excludeWords,
    lengthPreset,
    customInstructions,
    submit,
  ]);

  const handleDiscardAll = useCallback(() => {
    const fd = new FormData();
    fd.set("action", "discard");
    submit(fd, { method: "POST" });
  }, [submit]);

  const saveBarRef = useRef<boolean>(false);
  useEffect(() => {
    // Placeholder for App Bridge SaveBar integration once API surface is confirmed.
    saveBarRef.current = isDirty;
  }, [isDirty]);

  // Handle action response
  useEffect(() => {
    if (actionData?.ok) {
      if ((actionData as any).action === "save") {
        (app as any).toast.show("Settings saved successfully", { duration: 5000 });
        setIsDirty(false);
      } else if ((actionData as any).action === "discard") {
        // Reset to original values from loader
        setStoreName(store?.storeName ?? "");
        setContactEmail(store?.contactEmail ?? "");
        setContactPhone(store?.contactPhone ?? "");
        setBrandWebsite(store?.primaryDomain ?? "");
        setOwnerName(settings?.ownerName ?? "");
        setBrandName(settings?.brandName ?? "");
        setBrandVoice(settings?.brandVoice ?? "");
        setIncludeWords(settings?.includeWords ?? "");
        setExcludeWords(settings?.excludeWords ?? "");
        setLengthPreset(settings?.defaultLength ?? "medium");
        setCustomInstructions(settings?.customInstructions ?? "");
        setIsDirty(false);
        (app as any).toast.show("Changes discarded", { duration: 5000 });
      }
    } else if (actionData && !actionData.ok) {
      (app as any).toast.show("Failed to save settings", { duration: 5000 });
    }
  }, [actionData, app, store, settings]);

  return (
    <Page title="Settings">
      <BlockStack gap="400">
        <Card>
          <BlockStack gap="300">
            <Text as="h2" variant="headingMd">
              Store details
            </Text>
            <Text as="p" variant="bodyMd" tone="subdued">
              Manage your store identity and primary contact information. The
              myshopify URL is read-only.
            </Text>
            <InlineGrid columns={{ xs: 1, md: 2 }} gap="200">
              <TextField
                label="Store name"
                value={storeName}
                onChange={onStoreName}
                autoComplete="organization"
                disabled={isSubmitting}
              />
              <TextField
                type="email"
                label="Contact email"
                value={contactEmail}
                onChange={onContactEmail}
                autoComplete="email"
                helpText="Used for communications and as default reply-to."
                disabled={isSubmitting}
              />
              <TextField
                type="tel"
                label="Contact phone (optional)"
                value={contactPhone}
                onChange={onContactPhone}
                autoComplete="tel"
                disabled={isSubmitting}
              />
              <Select
                label="Industry"
                options={industryOptions}
                value={industry}
                onChange={onIndustry}
                disabled={isSubmitting}
              />
              <TextField
                label="Brand website (optional)"
                value={brandWebsite}
                onChange={onBrandWebsite}
                autoComplete="url"
                disabled={isSubmitting}
              />
            </InlineGrid>
            <TextField
              label="myshopify URL"
              value={myshopifyUrl}
              onChange={() => {}}
              disabled
              helpText="This is set by Shopify and cannot be changed."
              autoComplete="off"
            />
          </BlockStack>
        </Card>

        <Card>
          <BlockStack gap="300">
            <Text as="h2" variant="headingMd">
              Content preferences
            </Text>
            <Text as="p" variant="bodyMd" tone="subdued">
              Configure brand voice, tone, and global defaults for generated
              email content.
            </Text>
            <TextField
              label="Brand voice"
              value={brandVoice}
              onChange={onBrandVoice}
              multiline={4}
              helpText="Describe your tone and style (e.g., friendly, expert, witty)."
              autoComplete="off"
              disabled={isSubmitting}
            />
            <InlineGrid columns={{ xs: 1, md: 2 }} gap="200">
              <TextField
                label="Owner name"
                value={ownerName}
                onChange={onOwnerName}
                autoComplete="name"
                disabled={isSubmitting}
              />
              <TextField
                label="Brand name"
                value={brandName}
                onChange={onBrandName}
                autoComplete="organization"
                disabled={isSubmitting}
              />
              <TextField
                label="Include words/tone"
                value={includeWords}
                onChange={onIncludeWords}
                helpText="Comma-separated words or descriptors to prefer."
                autoComplete="off"
                disabled={isSubmitting}
              />
              <TextField
                label="Exclude words/tone"
                value={excludeWords}
                onChange={onExcludeWords}
                helpText="Comma-separated words or descriptors to avoid."
                autoComplete="off"
                disabled={isSubmitting}
              />
            </InlineGrid>
            <Select
              label="Default length"
              options={lengthOptions}
              value={lengthPreset}
              onChange={onLengthPreset}
              disabled={isSubmitting}
            />
            <TextField
              label="Custom instructions (global)"
              value={customInstructions}
              onChange={onCustomInstructions}
              multiline={4}
              helpText="Additional guidance applied to all generated emails."
              autoComplete="off"
              disabled={isSubmitting}
            />
          </BlockStack>
        </Card>

        <Box paddingBlockEnd="800">
          <PageActions
            secondaryActions={[{ 
              content: "Discard", 
              onAction: handleDiscardAll,
              loading: isDiscarding,
              disabled: isSubmitting || !isDirty
            }]}
            primaryAction={{ 
              content: "Save", 
              onAction: handleSaveAll, 
              disabled: !isDirty || isSubmitting,
              loading: isSubmitting && !isDiscarding
            }}
          />
        </Box>
      </BlockStack>
    </Page>
  );
}


