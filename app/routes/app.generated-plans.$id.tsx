/**
 * References:
 * - Polaris components https://polaris.shopify.com/components
 * - Remix loaders and actions https://remix.run/docs/en/main/route/route-files
 */
import type { MetaFunction, LoaderFunctionArgs, ActionFunctionArgs } from "@remix-run/node";
import { json } from "@remix-run/node";
import { useLoaderData, useActionData, useSubmit, useNavigation } from "@remix-run/react";
import { 
  Page, 
  Layout, 
  Card, 
  Text, 
  TextField, 
  Button, 
  InlineStack, 
  BlockStack,
  PageActions,
  Banner,
  InlineGrid,
  Badge,
  List,
  Box
} from "@shopify/polaris";
import { authenticate } from "../shopify.server";
import prisma from "../db.server";
import { CSVClientService } from "../utils/csv-client";
import { useCallback, useState, useEffect } from "react";

export const meta: MetaFunction<typeof loader> = ({ data }) => [
  { title: data?.plan?.title ? `Edit ${data.plan.title}` : "Email Plan Details" }
];

export async function loader({ request, params }: LoaderFunctionArgs) {
  const { session } = await authenticate.admin(request);
  const myshop = session?.shop ?? "";
  const planId = params.id;

  if (!planId) {
    throw new Response("Plan ID is required", { status: 400 });
  }

  // Get store
  const store = await prisma.store.findUnique({ where: { myshopifyUrl: myshop } });
  if (!store) {
    throw new Response("Store not found", { status: 404 });
  }

  // Fetch the plan and its results
  const plan = await prisma.generationRequest.findFirst({
    where: { 
      id: parseInt(planId),
      storeId: store.id 
    },
  });

  if (!plan) {
    throw new Response("Plan not found", { status: 404 });
  }

  const results = await prisma.generationResult.findMany({
    where: { requestId: plan.id },
    orderBy: { sendDate: 'asc' }
  });

  return json({ plan, results });
}

export async function action({ request, params }: ActionFunctionArgs) {
  const { session } = await authenticate.admin(request);
  const myshop = session?.shop ?? "";
  const planId = params.id;

  if (!planId) {
    return json({ error: "Plan ID is required" }, { status: 400 });
  }

  const formData = await request.formData();
  const action = formData.get("action");

  if (action === "download") {
    // Handle CSV download
    const store = await prisma.store.findUnique({ where: { myshopifyUrl: myshop } });
    if (!store) {
      return json({ error: "Store not found" }, { status: 404 });
    }

    const plan = await prisma.generationRequest.findFirst({
      where: { 
        id: parseInt(planId),
        storeId: store.id 
      },
    });

    if (!plan) {
      return json({ error: "Plan not found" }, { status: 404 });
    }

    const results = await prisma.generationResult.findMany({
      where: { requestId: plan.id },
      orderBy: { sendDate: 'asc' }
    });

    return json({ plan, results });
  }

  // Handle plan updates
  const title = String(formData.get("title") ?? "");
  const results = JSON.parse(String(formData.get("results") ?? "[]"));

  if (!title.trim()) {
    return json({ error: "Title is required" }, { status: 400 });
  }

  try {
    // Update plan title
    await prisma.generationRequest.update({
      where: { id: parseInt(planId) },
      data: { title }
    });

    // Update results
    for (const result of results) {
      await prisma.generationResult.update({
        where: { id: result.id },
        data: {
          subject: result.subject,
          body: result.body,
          displayText: result.displayText,
          productTitle: result.productTitle,
          productImageUrl: result.productImageUrl,
          productLink: result.productLink,
          ctaButton: result.ctaButton,
          stock: result.stock,
          sendDate: result.sendDate ? new Date(result.sendDate) : null,
        }
      });
    }

    return json({ success: true });
  } catch (error) {
    console.error("Update error:", error);
    return json({ error: "Failed to update plan" }, { status: 500 });
  }
}

export default function GeneratedPlanDetailRoute() {
  const { plan, results } = useLoaderData<typeof loader>();
  const actionData = useActionData<typeof action>();
  const submit = useSubmit();
  const navigation = useNavigation();

  const [editedResults, setEditedResults] = useState(results);
  const [editedTitle, setEditedTitle] = useState(plan.title);
  const [selectedEmailId, setSelectedEmailId] = useState<number | null>(results[0]?.id || null);
  const [isDirty, setIsDirty] = useState(false);
  const [isEditingTitle, setIsEditingTitle] = useState(false);

  const isSubmitting = navigation.state === "submitting";

  // Reset form when data changes
  useEffect(() => {
    setEditedResults(results);
    setEditedTitle(plan.title);
    setSelectedEmailId(results[0]?.id || null);
    setIsDirty(false);
    setIsEditingTitle(false);
  }, [results, plan.title]);

  const handleResultChange = useCallback((id: number, field: string, value: string) => {
    setEditedResults(prev => 
      prev.map(result => 
        result.id === id 
          ? { ...result, [field]: value }
          : result
      )
    );
    setIsDirty(true);
  }, []);

  const handleTitleChange = useCallback((value: string) => {
    setEditedTitle(value);
    setIsDirty(true);
  }, []);

  const handleSave = useCallback(() => {
    const formData = new FormData();
    formData.set("title", editedTitle);
    formData.set("results", JSON.stringify(editedResults));
    submit(formData, { method: "POST" });
  }, [editedTitle, editedResults, submit]);

  const handleDiscard = useCallback(() => {
    setEditedResults(results);
    setEditedTitle(plan.title);
    setIsDirty(false);
    setIsEditingTitle(false);
  }, [results, plan.title]);

  const handleDownloadCSV = useCallback(() => {
    const formData = new FormData();
    formData.set("action", "download");
    submit(formData, { method: "POST" });
  }, [submit]);

  // Handle CSV download from action response
  useEffect(() => {
    if (actionData && typeof actionData === 'object' && 'plan' in actionData && 'results' in actionData) {
      const csvService = new CSVClientService();
      const csvContent = csvService.generateCSVData(actionData.plan, actionData.results);
      const filename = `email-plan-${actionData.plan.title.replace(/[^a-zA-Z0-9]/g, '-')}-${new Date().toISOString().split('T')[0]}.csv`;
      csvService.downloadCSV(csvContent, filename);
    }
  }, [actionData]);

  const selectedEmail = editedResults.find(result => result.id === selectedEmailId);

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'COMPLETED':
        return <Badge tone="success">Completed</Badge>;
      case 'PENDING':
        return <Badge tone="attention">Pending</Badge>;
      case 'FAILED':
        return <Badge tone="critical">Failed</Badge>;
      default:
        return <Badge tone="info">{status}</Badge>;
    }
  };

  return (
    <Page 
      title={editedTitle}
      fullWidth
      backAction={{ content: "Email Plans", url: "/app/generated-email-plans" }}
      primaryAction={{
        content: "Save Changes",
        onAction: handleSave,
        loading: isSubmitting,
        disabled: !isDirty || isSubmitting,
      }}
      secondaryActions={[
        {
          content: "Download CSV",
          onAction: handleDownloadCSV,
          disabled: isSubmitting,
        },
        {
          content: "Discard",
          onAction: handleDiscard,
          disabled: !isDirty || isSubmitting,
        },
      ]}
    >
      {actionData && typeof actionData === 'object' && 'error' in actionData && (
        <Banner tone="critical" title="Error">
          {String(actionData.error)}
        </Banner>
      )}

      {actionData && typeof actionData === 'object' && 'success' in actionData && (
        <Banner tone="success" title="Success">
          Plan updated successfully!
        </Banner>
      )}



      <InlineGrid columns={['oneThird', 'twoThirds']} gap="200">
        {/* Left Column - Email List */}
        <Layout.Section>
          <Card>
            <BlockStack gap="400">
              <Text as="h2" variant="headingMd">Email List</Text>

              {/* Email List */}
              <BlockStack gap="200">
                {editedResults.map((result) => {
                  const sendDate = new Date(result.sendDate || new Date());
                  const formattedDate = `${sendDate.getMonth() + 1}.${sendDate.getDate()}`;
                  const isSelected = selectedEmailId === result.id;
                  
                  return (
                    <button
                      key={result.id}
                      type="button"
                      onClick={() => setSelectedEmailId(result.id)}
                      style={{ 
                        cursor: 'pointer',
                        width: '100%',
                        textAlign: 'left',
                        border: 'none',
                        background: 'none',
                        padding: 0,
                        margin: 0
                      }}
                    >
                      <Box
                        background={isSelected ? "bg-surface-selected" : "bg-surface"}
                        borderWidth="025"
                        borderColor={isSelected ? "border-emphasis-active" : "border"}
                        borderRadius="200"
                        padding="300"
                      >
                        <BlockStack gap="100">
                          <Text variant="bodyMd" as="span" fontWeight="medium">
                            {formattedDate}
                          </Text>
                          <Text variant="bodySm" as="span" tone="subdued">
                            {result.productTitle || 'No product'}
                          </Text>
                        </BlockStack>
                      </Box>
                    </button>
                  );
                })}
              </BlockStack>
            </BlockStack>
          </Card>
        </Layout.Section>

        {/* Right Column - Email Details */}
        <Layout.Section>
          {selectedEmail ? (
            <Card>
              <BlockStack gap="400">
                <Text as="h2" variant="headingMd">
                  Email Details - {new Date(selectedEmail.sendDate || new Date()).toLocaleDateString()}
                </Text>
                
                <TextField
                  label="Subject"
                  value={selectedEmail.subject}
                  onChange={(value) => handleResultChange(selectedEmail.id, 'subject', value)}
                  autoComplete="off"
                />
                <TextField
                  label="Body"
                  value={selectedEmail.body}
                  onChange={(value) => handleResultChange(selectedEmail.id, 'body', value)}
                  multiline={6}
                  autoComplete="off"
                />
                <TextField
                  label="Display Text"
                  value={selectedEmail.displayText || ''}
                  onChange={(value) => handleResultChange(selectedEmail.id, 'displayText', value)}
                  autoComplete="off"
                />
                <TextField
                  label="Product Title"
                  value={selectedEmail.productTitle || ''}
                  onChange={(value) => handleResultChange(selectedEmail.id, 'productTitle', value)}
                  autoComplete="off"
                />
                <TextField
                  label="Product Link"
                  value={selectedEmail.productLink || ''}
                  onChange={(value) => handleResultChange(selectedEmail.id, 'productLink', value)}
                  autoComplete="off"
                />
                <TextField
                  label="CTA Button"
                  value={selectedEmail.ctaButton || ''}
                  onChange={(value) => handleResultChange(selectedEmail.id, 'ctaButton', value)}
                  autoComplete="off"
                />
              </BlockStack>
            </Card>
          ) : (
            <Card>
              <BlockStack gap="400">
                <Text as="h2" variant="headingMd">Plan Details</Text>
                <Text variant="bodyMd" as="p">
                  Select an email from the list to edit its details.
                </Text>
              </BlockStack>
            </Card>
          )}
        </Layout.Section>
      </InlineGrid>
    </Page>
  );
}
