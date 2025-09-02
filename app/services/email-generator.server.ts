/**
 * References:
 * - OpenAI SDK https://github.com/openai/openai-node
 * - Shopify Admin API GraphQL https://shopify.dev/docs/api/admin-graphql
 * - Date manipulation https://date-fns.org/
 */
import OpenAI from "openai";
import prisma from "../db.server";
import { authenticate } from "../shopify.server";

const openai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY,
});

interface Product {
  id: string;
  title: string;
  url: string;
  image?: string;
  price?: string;
  stock?: number;
}

interface EmailPlan {
  sendDate: Date;
  heroProduct: Product;
  subject: string;
  body: string;
  displayText?: string;
  ctaButton?: string;
}

interface GenerationRequest {
  title: string;
  month: string;
  collectionId: string;
  frequencyPerWeek: number;
  storeId: number;
  session: any; // Add session parameter
}

interface ValidationError {
  field: string;
  message: string;
}

export class EmailGeneratorService {
  private async fetchCollectionProducts(collectionId: string, accessToken: string, shop: string): Promise<Product[]> {
    // Extract numeric ID from GID if it's already a GID
    let numericCollectionId = collectionId;
    if (collectionId.startsWith('gid://')) {
      numericCollectionId = collectionId.split('/').pop() || collectionId;
    }
    
    // Fetch collection products using Shopify Admin GraphQL API
    const query = `
      query getCollectionProducts($collectionId: ID!) {
        collection(id: $collectionId) {
          id
          title
          products(first: 250) {
            edges {
              node {
                id
                title
                handle
                images(first: 1) {
                  edges {
                    node {
                      url
                    }
                  }
                }
                priceRangeV2 {
                  minVariantPrice {
                    amount
                    currencyCode
                  }
                }
                variants(first: 1) {
                  edges {
                    node {
                      id
                      price
                      availableForSale
                      inventoryQuantity
                    }
                  }
                }
              }
            }
          }
        }
      }
    `;

    const response = await fetch(`https://${shop}/admin/api/2025-01/graphql.json`, {
      method: 'POST',
      headers: {
        'X-Shopify-Access-Token': accessToken,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        query,
        variables: {
          collectionId: `gid://shopify/Collection/${numericCollectionId}`
        }
      }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      console.error('Shopify GraphQL API Error:', response.status, errorText);
      throw new Error(`Failed to fetch collection products: ${response.status} ${response.statusText}`);
    }

    const data = await response.json();
    
    if (data.errors) {
      console.error('GraphQL Errors:', data.errors);
      throw new Error(`GraphQL errors: ${data.errors.map((e: any) => e.message).join(', ')}`);
    }

    const products = data.data.collection?.products?.edges || [];
    return products.map((edge: any) => {
      const product = edge.node;
      const imageUrl = product.images?.edges?.[0]?.node?.url;
      const price = product.priceRangeV2?.minVariantPrice?.amount;
      const currency = product.priceRangeV2?.minVariantPrice?.currencyCode;
      
      const variant = product.variants?.edges?.[0]?.node;
      const stock = variant?.inventoryQuantity || 0;
      
      return {
        id: product.id.split('/').pop(), // Extract ID from GID
        title: product.title,
        url: `https://${shop}/products/${product.handle}`,
        image: imageUrl,
        price: price ? `${price} ${currency}` : undefined,
        stock: stock,
      };
    });
  }

  private getWeeksInMonth(month: string, year: number = new Date().getFullYear()): Date[][] {
    // If the month is in the past, use current year
    const now = new Date();
    const targetDate = new Date(`${month} 1, ${year}`);
    if (targetDate < now && targetDate.getFullYear() === now.getFullYear()) {
      year = now.getFullYear();
    }
    const monthIndex = new Date(`${month} 1, ${year}`).getMonth();
    const firstDay = new Date(year, monthIndex, 1);
    const lastDay = new Date(year, monthIndex + 1, 0);
    
    const weeks: Date[][] = [];
    let currentWeek: Date[] = [];
    let currentDate = new Date(firstDay);

    // Add days from previous month to complete first week
    const firstDayOfWeek = firstDay.getDay();
    for (let i = 0; i < firstDayOfWeek; i++) {
      const prevDate = new Date(firstDay);
      prevDate.setDate(prevDate.getDate() - (firstDayOfWeek - i));
      currentWeek.push(prevDate);
    }

    while (currentDate <= lastDay) {
      currentWeek.push(new Date(currentDate));
      
      if (currentWeek.length === 7) {
        weeks.push(currentWeek);
        currentWeek = [];
      }
      
      currentDate.setDate(currentDate.getDate() + 1);
    }

    // Add remaining days to complete last week
    if (currentWeek.length > 0) {
      while (currentWeek.length < 7) {
        const nextDate = new Date(currentDate);
        currentWeek.push(nextDate);
        currentDate.setDate(currentDate.getDate() + 1);
      }
      weeks.push(currentWeek);
    }

    return weeks;
  }

  private scheduleEmails(weeks: Date[][], emailsPerWeek: number, products: Product[]): EmailPlan[] {
    const plans: EmailPlan[] = [];
    let productIndex = 0;
    const usedProductsInWeek = new Set<string>();

    for (const week of weeks) {
      const weekStart = week[0];
      const weekEnd = week[6];
      
      // Check if week has any days in the target month
      const targetMonth = new Date(weekStart).getMonth();
      const hasDaysInMonth = week.some(date => date.getMonth() === targetMonth);
      
      if (!hasDaysInMonth) continue;

      // Calculate email dates for this week
      const emailDates: Date[] = [];
      const daysInWeek = 7;
      const spacing = daysInWeek / (emailsPerWeek + 1);
      
      for (let i = 1; i <= emailsPerWeek; i++) {
        const dayOffset = Math.floor(spacing * i);
        const emailDate = new Date(weekStart);
        emailDate.setDate(emailDate.getDate() + dayOffset);
        
        // Ensure email date is within the target month
        if (emailDate.getMonth() === targetMonth) {
          emailDates.push(emailDate);
        }
      }

      // Assign products to email dates
      for (const emailDate of emailDates) {
        let selectedProduct = products[productIndex % products.length];
        
        // Try to avoid repeating products in the same week
        if (usedProductsInWeek.has(selectedProduct.id) && products.length > emailsPerWeek) {
          // Find next available product
          for (let i = 1; i < products.length; i++) {
            const nextProduct = products[(productIndex + i) % products.length];
            if (!usedProductsInWeek.has(nextProduct.id)) {
              selectedProduct = nextProduct;
              break;
            }
          }
        }
        
        usedProductsInWeek.add(selectedProduct.id);
        productIndex++;
        
        plans.push({
          sendDate: emailDate,
          heroProduct: selectedProduct,
          subject: "", // Will be generated by OpenAI
          body: "", // Will be generated by OpenAI
        });
      }
      
      usedProductsInWeek.clear();
    }

    return plans;
  }

  private async generateEmailContent(
    product: Product,
    brandContext: any,
    month: string
  ): Promise<{ subject: string; body: string; displayText?: string; ctaButton?: string }> {
    const prompt = `
You are an expert email marketing copywriter. Generate a compelling promotional email for a Shopify store.

Product Information:
- Title: ${product.title}
- Price: ${product.price || 'Price not available'}
- URL: ${product.url}

Brand Context:
- Brand Name: ${brandContext.brandName || 'Our brand'}
- Brand Voice: ${brandContext.brandVoice || 'Professional and friendly'}
- Owner Name: ${brandContext.ownerName || 'The team'}
- Include Words: ${brandContext.includeWords || 'None specified'}
- Exclude Words: ${brandContext.excludeWords || 'None specified'}
- Custom Instructions: ${brandContext.customInstructions || 'None'}

Requirements:
- Generate a subject line (max 60 characters)
- Generate email body (engaging, promotional, includes CTA)
- Generate a brief display text for email preview (max 100 characters)
- Generate a compelling call-to-action button text (max 20 characters)
- Use the brand voice and tone specified
- Include the specified words if provided
- Avoid the excluded words if provided
- Make it relevant for ${month}

Format your response as JSON:
{
  "subject": "Your subject line here",
  "body": "Your email body here",
  "displayText": "Your display text here",
  "ctaButton": "Your CTA button text here"
}
`;

    try {
      const completion = await openai.chat.completions.create({
        model: "gpt-4",
        messages: [
          {
            role: "system",
            content: "You are a professional email marketing copywriter. Always respond with valid JSON."
          },
          {
            role: "user",
            content: prompt
          }
        ],
        temperature: 0.7,
        max_tokens: 1000,
      });

      const response = completion.choices[0]?.message?.content;
      if (!response) {
        throw new Error("No response from OpenAI");
      }

      const parsed = JSON.parse(response);
      return {
        subject: parsed.subject || "Check out this amazing product!",
        body: parsed.body || "We think you'll love this product!",
        displayText: parsed.displayText || "Discover amazing products",
        ctaButton: parsed.ctaButton || "Shop Now",
      };
    } catch (error) {
      console.error("OpenAI generation error:", error);
      return {
        subject: `Check out ${product.title}!`,
        body: `We think you'll love ${product.title}! Click the link to learn more.`,
        displayText: `Discover ${product.title}`,
        ctaButton: "Shop Now",
      };
    }
  }

  public async generateEmailPlan(request: GenerationRequest): Promise<{
    success: boolean;
    plans?: EmailPlan[];
    errors?: ValidationError[];
    warnings?: string[];
  }> {
    const errors: ValidationError[] = [];
    const warnings: string[] = [];

    // Validation
    if (!request.title?.trim()) {
      errors.push({ field: "title", message: "Plan title is required" });
    }
    if (!request.month?.trim()) {
      errors.push({ field: "month", message: "Month is required" });
    }
    if (!request.collectionId?.trim()) {
      errors.push({ field: "collectionId", message: "Collection is required" });
    }

    if (errors.length > 0) {
      return { success: false, errors };
    }

    // Clamp frequency to 7
    if (request.frequencyPerWeek > 7) {
      warnings.push(`Email frequency clamped from ${request.frequencyPerWeek} to 7`);
      request.frequencyPerWeek = 7;
    }

    try {
      // Get store and settings
      const store = await prisma.store.findUnique({
        where: { id: request.storeId },
        include: { settings: true }
      });

      if (!store) {
        errors.push({ field: "store", message: "Store not found" });
        return { success: false, errors };
      }

      // Get Shopify access token
      const accessToken = request.session?.accessToken;

      if (!accessToken) {
        errors.push({ field: "auth", message: "Shopify authentication required" });
        return { success: false, errors };
      }

      // Fetch collection products
              const products = await this.fetchCollectionProducts(request.collectionId, accessToken, store.myshopifyUrl);

      if (products.length === 0) {
        errors.push({ field: "collection", message: "Collection is empty" });
        return { success: false, errors };
      }

      // Get weeks in month
      const weeks = this.getWeeksInMonth(request.month);
      
      // Schedule emails
      const scheduledPlans = this.scheduleEmails(weeks, request.frequencyPerWeek, products);

      if (scheduledPlans.length === 0) {
        errors.push({ field: "scheduling", message: "No valid email dates found for the selected month" });
        return { success: false, errors };
      }

      // Generate content for each email
      const brandContext = store.settings || {};
      const plansWithContent: EmailPlan[] = [];

      for (const plan of scheduledPlans) {
        const content = await this.generateEmailContent(plan.heroProduct, brandContext, request.month);
        plansWithContent.push({
          ...plan,
          subject: content.subject,
          body: content.body,
          displayText: content.displayText,
          ctaButton: content.ctaButton,
        });
      }

      return {
        success: true,
        plans: plansWithContent,
        warnings: warnings.length > 0 ? warnings : undefined,
      };

    } catch (error) {
      console.error("Email generation error:", error);
      errors.push({ field: "generation", message: "Failed to generate email plan" });
      return { success: false, errors };
    }
  }
}
