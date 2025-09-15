import { Composio } from '@composio/core';
import { generateText, stepCountIs } from 'ai';
import { v4 as uuidv4 } from 'uuid';
import { VercelProvider } from '@composio/vercel'
import { existsSync, writeFileSync, readFileSync } from 'fs';


const composio = new Composio({
  apiKey: process.env.COMPOSIO_API_KEY,
  provider: new VercelProvider()
});

const userId = "ani@smithery.ai";

// List connected accounts for a user
async function listConnectedAccounts(userId: string) {
  try {
    const connectedAccounts = await composio.connectedAccounts.list({
      userIds: [userId],
    });
    
    // Create mapping of toolkit slugs to connection IDs
    const connectedToolkitMap = new Map();
    connectedAccounts.items.forEach(account => {
      connectedToolkitMap.set(account.toolkit.slug.toUpperCase(), account.id);
    });
    
    return {
      accounts: connectedAccounts.items,
      toolkitMap: connectedToolkitMap
    };
  } catch (error) {
    console.error('Error listing connected accounts:', error);
    return { accounts: [], toolkitMap: new Map() };
  }
}

// Check connection status
async function checkConnectionStatus(connectionId: string) {
  try {
    const connection = await composio.connectedAccounts.waitForConnection(connectionId);
    return {
      id: connection.id,
      status: connection.status,
      authConfig: connection.authConfig,
      data: connection.data,
    };
  } catch (error) {
    console.error('Error checking connection status:', error);
    return null;
  }
}

// Delete a connection
async function deleteConnection(connectionId: string) {
  try {
    await composio.connectedAccounts.delete(connectionId);
    return { success: true, message: 'Connection deleted successfully' };
  } catch (error) {
    console.error('Error deleting connection:', error);
    return { success: false, message: 'Failed to delete connection' };
  }
}

// Clean up invalid connections
async function cleanupInvalidConnections(userId: string) {
  try {
    const { accounts } = await listConnectedAccounts(userId);
    const invalidConnections = [];
    
    for (const account of accounts) {
      try {
        const connection = await composio.connectedAccounts.get(account.id);
        if (connection.status !== 'ACTIVE') {
          invalidConnections.push(account.id);
        }
      } catch (error) {
        console.log(`Connection ${account.id} appears to be invalid, marking for cleanup`);
        invalidConnections.push(account.id);
      }
    }
    
    // Delete invalid connections
    for (const connectionId of invalidConnections) {
      console.log(`Deleting invalid connection: ${connectionId}`);
      await deleteConnection(connectionId);
    }
    
    return invalidConnections.length;
  } catch (error) {
    console.error('Error cleaning up connections:', error);
    return 0;
  }
}

// Validate connection status before using
async function validateConnection(userId: string, connectionId: string) {
  try {
    const connection = await composio.connectedAccounts.get(connectionId);
    console.log(`Connection status: ${connection.status}`);
    return connection.status === 'ACTIVE';
  } catch (error) {
    console.error('Error validating connection:', error);
    return false;
  }
}

// Use existing connection if available
async function useExistingConnection(userId: string, connectionId: string) {
  try {
    console.log(`Using existing connection: ${connectionId}`);
    
    // First validate the connection
    const isValid = await validateConnection(userId, connectionId);
    if (!isValid) {
      console.log('Connection is not active, attempting to refresh...');
      // Try to refresh the connection
      try {
        await composio.connectedAccounts.refresh(connectionId);
        console.log('Connection refreshed successfully');
      } catch (refreshError) {
        console.error('Failed to refresh connection:', refreshError);
        console.log('Connection needs to be re-established');
        return null; // Signal that re-authentication is needed
      }
    }
    
    const tools = await composio.tools.get(userId, { toolkits: ['gmail'] });
    console.log('Available Gmail tools:', Object.keys(tools));
    return tools;
  } catch (error) {
    console.error('Error using existing connection:', error);
    if (error instanceof Error && error.message && error.message.includes('refresh_token')) {
      console.log('OAuth refresh token issue detected. Connection needs to be re-established.');
      return null; // Signal that re-authentication is needed
    }
    return {};
  }
}

// Get toolkit data with connection status
async function getToolkitsWithConnectionStatus(userId: string) {
  const { accounts, toolkitMap } = await listConnectedAccounts(userId);
  
  const SUPPORTED_TOOLKITS = ['GMAIL', 'GOOGLECALENDAR', 'GITHUB', 'NOTION'];
  
  // Fetch toolkit data from slugs
  const toolkitPromises = SUPPORTED_TOOLKITS.map(async slug => {
    try {
      const toolkit = await composio.toolkits.get(slug);
      const connectionId = toolkitMap.get(slug.toUpperCase());
      
      return {
        name: toolkit.name,
        slug: toolkit.slug,
        description: toolkit.meta?.description,
        logo: toolkit.meta?.logo,
        categories: toolkit.meta?.categories,
        isConnected: !!connectionId,
        connectionId: connectionId || undefined,
      };
    } catch (error) {
      console.error(`Error fetching toolkit ${slug}:`, error);
      return {
        name: slug,
        slug: slug,
        description: 'Toolkit not available',
        logo: null,
        categories: [],
        isConnected: false,
        connectionId: undefined,
      };
    }
  });
  
  const toolkits = await Promise.all(toolkitPromises);
  return { toolkits, connectedAccounts: accounts };
}

async function composioSignUp() {
	const connectionRequest = await composio.connectedAccounts.initiate(
		userId,
		process.env.COMPOSIO_CONNECTION_ID || ""
	  );
	  
	  // redirect the user to the OAuth flow
	  const redirectUrl = connectionRequest.redirectUrl;
	  console.log(`Please authorize the app by visiting this URL: ${redirectUrl}`);
	  
	  // wait for connection to be established
	  const connectedAccount = await connectionRequest.waitForConnection();
	  console.log(`Connection established successfully! Connected account id: ${connectedAccount.id}`);
}

// Handle OAuth refresh token issues
async function handleOAuthRefreshIssue(userId: string) {
  console.log('Handling OAuth refresh token issue...');
  
  // Clean up any invalid connections first
  const cleanedCount = await cleanupInvalidConnections(userId);
  if (cleanedCount > 0) {
    console.log(`Cleaned up ${cleanedCount} invalid connections`);
  }
  
  // Try to re-establish connection
  console.log('Initiating fresh OAuth connection...');
  try {
    await composioSignUp();
    console.log('Fresh connection initiated! Please complete the OAuth flow.');
    return true;
  } catch (error) {
    console.error('Error initiating fresh connection:', error);
    return false;
  }
}

// Demonstrate connected account functionality
async function demonstrateConnectedAccounts() {
  console.log('=== Connected Account Management Demo ===\n');
  
  // 1. List all connected accounts
  console.log('1. Listing connected accounts...');
  const { toolkits, connectedAccounts } = await getToolkitsWithConnectionStatus(userId);
  
  console.log('Connected accounts:', connectedAccounts.length);
  console.log('Available toolkits with connection status:');
  toolkits.forEach(toolkit => {
    console.log(`- ${toolkit.name} (${toolkit.slug}): ${toolkit.isConnected ? 'Connected' : 'Not Connected'}`);
    if (toolkit.isConnected) {
      console.log(`  Connection ID: ${toolkit.connectionId}`);
    }
  });
  
  // 2. Check if Gmail is connected and get tools accordingly
  const gmailToolkit = toolkits.find(t => t.slug.toLowerCase() === 'gmail');
  if (gmailToolkit && gmailToolkit.isConnected) {
    console.log('\n2. Gmail is connected! Fetching Gmail tools...');
    try {
      const tools = await composio.tools.get(userId, { toolkits: ['gmail'] });
      console.log('Available Gmail tools:', Object.keys(tools));
      return tools;
    } catch (error) {
      console.error('Error fetching Gmail tools:', error);
      if (error instanceof Error && error.message && error.message.includes('refresh_token')) {
        console.log('OAuth refresh token issue detected. Attempting to fix...');
        const success = await handleOAuthRefreshIssue(userId);
        return success ? {} : {};
      }
      return {};
    }
  } else {
    // Try to use existing connection from connection.json if available
    if (existsSync('connection.json')) {
      const connectionData = JSON.parse(readFileSync('connection.json', 'utf8'));
      if (connectionData.id && connectionData.status === 'ACTIVE') {
        console.log('\n2. Using existing connection from connection.json...');
        const tools = await useExistingConnection(userId, connectionData.id);
        
        // If tools is null, it means re-authentication is needed
        if (tools === null) {
          console.log('\n2a. Existing connection needs re-authentication. Initiating new connection...');
          try {
            await composioSignUp();
            console.log('Connection initiated! Please complete the OAuth flow.');
          } catch (error) {
            console.error('Error initiating connection:', error);
          }
          return {};
        }
        
        return tools;
      }
    }
    
    console.log('\n2. Gmail is not connected. Initiating connection...');
    try {
      await composioSignUp();
      console.log('Connection initiated! Please complete the OAuth flow.');
    } catch (error) {
      console.error('Error initiating connection:', error);
    }
    return {};
  }
}

try {
  const tools = await demonstrateConnectedAccounts();

  // Only proceed with email analysis if Gmail tools are available
  if (Object.keys(tools).length > 0) {
    const recipient = {
      name: "henry mao",
      email: "henry@smithery.ai"
    }

    console.log('\n3. Analyzing emails with AI...');
    const output = await generateText({
      model: "google/gemini-2.0-flash",
      prompt: `You are helping summarize ${recipient.name} as detailed as possible from how he communicates with me in all emails from ${recipient.email}. 
      Include a list of communication traits and quoted examples for each. Try to read as many emails from ${recipient.email} as possible; the more the better. Aim for around 50
      In quotes and only in quotes, when quoting proper nouns, replace them with <category>, i.e. instead of "John doe", say "<Firstname> <lastname>". 
      Include as many quotes as possible for each trait. When describing ${recipient.name}, use the second person voice, i.e. instead of "he", use "you".
	  When calling a tool, make verbose False`,
      tools,
      stopWhen: stepCountIs(100)
    });

    writeFileSync('output.json', JSON.stringify(output, null, 2));
    console.log('Output:', output.text);
    console.log('Tool results:', output.toolCalls, output.toolResults);
  } else {
    console.log('\n3. Skipping email analysis - no Gmail tools available');
  }
} catch (error) {
  console.error('Error in main execution:', error);
}
