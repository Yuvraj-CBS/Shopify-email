import type { HeadersFunction, LoaderFunctionArgs } from "@remix-run/node";
import { Link, Outlet, useLoaderData, useNavigation, useRouteError } from "@remix-run/react";
import { boundary } from "@shopify/shopify-app-remix/server";
import { AppProvider } from "@shopify/shopify-app-remix/react";
import { NavMenu } from "@shopify/app-bridge-react";
import createApp from "@shopify/app-bridge";
import { Loading } from "@shopify/app-bridge/actions";
import { useEffect, useMemo, useRef } from "react";
import polarisStyles from "@shopify/polaris/build/esm/styles.css?url";

import { authenticate } from "../shopify.server";

export const links = () => [{ rel: "stylesheet", href: polarisStyles }];

export const loader = async ({ request }: LoaderFunctionArgs) => {
  await authenticate.admin(request);

  return { apiKey: process.env.SHOPIFY_API_KEY || "" };
};

function AppBridgeNavigationLoading({ apiKey }: { apiKey: string }) {
  const navigation = useNavigation();
  const appRef = useRef<any>(null);
  const loadingRef = useRef<any>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (!appRef.current) {
      const url = new URL(window.location.href);
      const host = url.searchParams.get("host") ?? "";
      appRef.current = createApp({ apiKey, host, forceRedirect: true });
    }
    if (!loadingRef.current) {
      loadingRef.current = Loading.create(appRef.current);
    }
    const busy = navigation.state === "loading" || navigation.state === "submitting";
    if (busy) {
      loadingRef.current?.dispatch(Loading.Action.START);
    } else {
      loadingRef.current?.dispatch(Loading.Action.STOP);
    }
  }, [apiKey, navigation.state]);

  return null;
}

export default function App() {
  const { apiKey } = useLoaderData<typeof loader>();

  return (
    <AppProvider isEmbeddedApp apiKey={apiKey}>
      <AppBridgeNavigationLoading apiKey={apiKey} />
      <NavMenu>
        <Link to="/app" rel="home">Home</Link>
        <Link to="/app/generated-email-plans">Generated Email Plans</Link>
        <Link to="/app/settings">Settings</Link>
      </NavMenu>
      <Outlet />
    </AppProvider>
  );
}

// Shopify needs Remix to catch some thrown responses, so that their headers are included in the response.
export function ErrorBoundary() {
  return boundary.error(useRouteError());
}

export const headers: HeadersFunction = (headersArgs) => {
  return boundary.headers(headersArgs);
};
