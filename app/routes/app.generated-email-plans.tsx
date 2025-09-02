/**
 * References:
 * - Polaris IndexTable https://polaris.shopify.com/components/index-table
 * - Remix loaders https://remix.run/docs/en/main/route/route-files
 */
import type { MetaFunction, LoaderFunctionArgs } from "@remix-run/node";
import { json } from "@remix-run/node";
import { useLoaderData, useNavigate } from "@remix-run/react";
import { Page, Card, IndexTable, Text, Badge, Button, InlineStack, Modal } from "@shopify/polaris";
import { authenticate } from "../shopify.server";
import prisma from "../db.server";
import { CSVClientService } from "../utils/csv-client";
import { useCallback, useState } from "react";
import { PageDownIcon, DeleteIcon, EditIcon } from "@shopify/polaris-icons";

export const meta: MetaFunction = () => [
  { title: "Generated Email Plans" }
];

export async function loader({ request }: LoaderFunctionArgs) {
  const { session } = await authenticate.admin(request);
  const myshop = session?.shop ?? "";
  
  // Get store
  const store = await prisma.store.findUnique({ where: { myshopifyUrl: myshop } });
  if (!store) {
    return json({ plans: [] });
  }

  // Fetch all generation requests with email count
  const plans = await prisma.generationRequest.findMany({
    where: { storeId: store.id },
    include: {
      _count: {
        select: { results: true }
      }
    },
    orderBy: { requestedAt: 'desc' }
  });

  return json({ plans });
}



export default function GeneratedEmailPlansRoute() {
  const { plans } = useLoaderData<typeof loader>();
  const navigate = useNavigate();
  const [downloadingId, setDownloadingId] = useState<number | null>(null);
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [planToDelete, setPlanToDelete] = useState<number | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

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

  const handleDownloadCSV = useCallback(async (planId: number) => {
    if (downloadingId === planId) return;
    
    setDownloadingId(planId);
    
    try {
      const response = await fetch(`/app/generated-plans/${planId}/csv`);
      if (!response.ok) {
        throw new Error('Failed to fetch CSV data');
      }
      
      const data = await response.json();
      const csvService = new CSVClientService();
      const csvContent = csvService.generateCSVData(data.plan, data.results);
      
      const filename = `email-plan-${data.plan.title.replace(/[^a-zA-Z0-9]/g, '-')}-${new Date().toISOString().split('T')[0]}.csv`;
      csvService.downloadCSV(csvContent, filename);
    } catch (error) {
      console.error('Download failed:', error);
    } finally {
      setDownloadingId(null);
    }
  }, [downloadingId]);

  const handleEdit = useCallback((planId: number) => {
    navigate(`/app/generated-plans/${planId}`);
  }, [navigate]);

  const handleDelete = useCallback((planId: number) => {
    setPlanToDelete(planId);
    setDeleteModalOpen(true);
  }, []);

  const confirmDelete = useCallback(async () => {
    if (!planToDelete) return;
    
    setIsDeleting(true);
    try {
      const response = await fetch(`/app/generated-email-plans/${planToDelete}`, {
        method: 'DELETE',
      });
      
      if (response.ok) {
        // Refresh the page to show updated data
        window.location.reload();
      } else {
        console.error('Failed to delete plan');
      }
    } catch (error) {
      console.error('Error deleting plan:', error);
    } finally {
      setIsDeleting(false);
      setDeleteModalOpen(false);
      setPlanToDelete(null);
    }
  }, [planToDelete]);

  const cancelDelete = useCallback(() => {
    setDeleteModalOpen(false);
    setPlanToDelete(null);
  }, []);

  const resourceName = {
    singular: "email plan",
    plural: "email plans",
  };

  const rowMarkup = plans.map((plan, index) => (
    <IndexTable.Row 
      id={plan.id.toString()} 
      key={plan.id} 
      selected={false} 
      position={index}
    >
      <IndexTable.Cell>
        <Text variant="bodyMd" as="span" fontWeight="semibold">
          {plan.title}
        </Text>
      </IndexTable.Cell>
      <IndexTable.Cell>
        {getStatusBadge(plan.status)}
      </IndexTable.Cell>
      <IndexTable.Cell>
        <Text variant="bodyMd" as="span">
          {new Date(plan.requestedAt).toLocaleDateString('en-US', {
            month: 'long',
            year: 'numeric'
          })}
        </Text>
      </IndexTable.Cell>
      <IndexTable.Cell>
        <Text variant="bodyMd" as="span">
          {new Date(plan.requestedAt).toLocaleDateString('en-US', {
            month: 'short',
            day: 'numeric',
            year: 'numeric'
          })}
        </Text>
      </IndexTable.Cell>
      <IndexTable.Cell>
        <Text variant="bodyMd" as="span">
          {plan._count.results}
        </Text>
      </IndexTable.Cell>
      <IndexTable.Cell>
        <InlineStack gap="200">
          {plan.status === "COMPLETED" && (
            <Button
              icon={EditIcon}
              size="slim"
              onClick={() => handleEdit(plan.id)}
              disabled={downloadingId !== null}
            />
          )}
          {plan.status === "PROCESSING" && (
            <Button
              icon={EditIcon}
              size="slim"
              loading={true}
              disabled={true}
            />
          )}
          {plan.status === "COMPLETED" && (
            <Button
              icon={PageDownIcon}
              size="slim"
              onClick={() => handleDownloadCSV(plan.id)}
              loading={downloadingId === plan.id}
              disabled={downloadingId !== null}
            />
          )}
          <Button
            icon={DeleteIcon}
            size="slim"
            tone="critical"
            onClick={() => handleDelete(plan.id)}
            disabled={downloadingId !== null}
          />
        </InlineStack>
      </IndexTable.Cell>
    </IndexTable.Row>
  ));

  // Handle empty state
  if (!plans || plans.length === 0) {
    return (
      <Page title="Generated Email Plans" fullWidth>
        <Card>
          <div style={{ padding: '2rem', textAlign: 'center' }}>
            <Text variant="bodyMd" as="p">
              No email plans generated yet. Create your first plan from the home page.
            </Text>
          </div>
        </Card>
      </Page>
    );
  }

  return (
    <Page title="Generated Email Plans" fullWidth>
      <Card padding="0">
        <IndexTable
          resourceName={resourceName}
          itemCount={plans.length}
          headings={[
            { title: "Title" },
            { title: "Status" },
            { title: "Month" },
            { title: "Generated at" },
            { title: "Email Count" },
            { title: "Actions" },
          ]}
          selectable={false}
        >
          {rowMarkup}
        </IndexTable>
      </Card>

      <Modal
        open={deleteModalOpen}
        onClose={cancelDelete}
        title="Delete Email Plan"
        primaryAction={{
          content: "Delete",
          destructive: true,
          onAction: confirmDelete,
          loading: isDeleting,
        }}
        secondaryActions={[
          {
            content: "Cancel",
            onAction: cancelDelete,
            disabled: isDeleting,
          },
        ]}
      >
        <Modal.Section>
          <Text variant="bodyMd" as="p">
            Are you sure you want to delete this email plan? This action cannot be undone and will permanently remove all associated email data.
          </Text>
        </Modal.Section>
      </Modal>
    </Page>
  );
}


