targetScope = 'resourceGroup'

@description('Azure region for the pilot. Verify service availability and pricing before deployment.')
param location string = 'southeastasia'

@allowed(['dev', 'staging', 'production'])
@description('Deployment environment.')
param environmentName string

@description('PostgreSQL SKU selected after reviewing availability and cost in the chosen region.')
param postgresSkuName string

@allowed(['Burstable', 'GeneralPurpose', 'MemoryOptimized'])
param postgresTier string = 'Burstable'

@description('PostgreSQL administrator login used only for initial database administration.')
param postgresAdminLogin string = 'jadwalinadmin'

@secure()
@description('PostgreSQL administrator password. Supply through a secure deployment parameter.')
param postgresAdminPassword string

@secure()
@description('Least-privilege application database connection string stored in Key Vault.')
param databaseConnectionString string

@minValue(7)
@maxValue(35)
param backupRetentionDays int = 14

var suffix = uniqueString(resourceGroup().id, environmentName)
var storageAccountName = 'jdl${suffix}'
var keyVaultName = 'jdl-kv-${suffix}'
var postgresName = 'jadwalin-pg-${suffix}'
var functionPlanName = 'jadwalin-fc-${suffix}'
var functionAppName = 'jadwalin-api-${suffix}'
var staticWebAppName = 'jadwalin-web-${suffix}'
var logAnalyticsName = 'jadwalin-log-${suffix}'
var appInsightsName = 'jadwalin-insights-${suffix}'
var isProduction = environmentName == 'production'
var commonTags = {
  application: 'Jadwalin'
  environment: environmentName
  managedBy: 'Bicep'
}

module logAnalytics 'br/public:avm/res/operational-insights/workspace:0.16.2' = {
  name: 'logAnalytics'
  params: {
    name: logAnalyticsName
    location: location
    tags: commonTags
  }
}

module appInsights 'br/public:avm/res/insights/component:0.8.0' = {
  name: 'appInsights'
  params: {
    name: appInsightsName
    location: location
    workspaceResourceId: logAnalytics.outputs.resourceId
    tags: commonTags
  }
}

module storage 'br/public:avm/res/storage/storage-account:0.33.4' = {
  name: 'storage'
  params: {
    name: storageAccountName
    location: location
    skuName: 'Standard_LRS'
    kind: 'StorageV2'
    allowBlobPublicAccess: false
    allowSharedKeyAccess: false
    supportsHttpsTrafficOnly: true
    minimumTlsVersion: 'TLS1_2'
    tags: commonTags
  }
}

module storageDeploymentContainer 'br/public:avm/res/storage/storage-account/blob-service/container:0.3.5' = {
  name: 'storageDeploymentContainer'
  params: {
    name: 'function-deployment'
    storageAccountName: storage.outputs.name
    publicAccess: 'None'
    enableTelemetry: false
  }
}

module virtualNetwork 'br/public:avm/res/network/virtual-network:0.11.0' = {
  name: 'virtualNetwork'
  params: {
    name: 'jadwalin-vnet-${suffix}'
    location: location
    addressPrefixes: [
      '10.40.0.0/16'
    ]
    subnets: [
      {
        name: 'postgres-delegated'
        addressPrefix: '10.40.0.0/28'
        delegation: 'Microsoft.DBforPostgreSQL/flexibleServers'
      }
      {
        name: 'functions-integration'
        addressPrefix: '10.40.1.0/26'
        delegation: 'Microsoft.Web/serverFarms'
      }
    ]
    tags: commonTags
  }
}

module postgresPrivateDns 'br/public:avm/res/network/private-dns-zone:0.8.1' = {
  name: 'postgresPrivateDns'
  params: {
    name: 'private.postgres.database.azure.com'
    location: 'global'
    tags: commonTags
  }
}

module postgresPrivateDnsLink 'br/public:avm/res/network/private-dns-zone/virtual-network-link:0.1.0' = {
  name: 'postgresPrivateDnsLink'
  params: {
    privateDnsZoneName: 'private.postgres.database.azure.com'
    name: 'jadwalin-vnet-link-${suffix}'
    virtualNetworkResourceId: virtualNetwork.outputs.resourceId
    registrationEnabled: false
    tags: commonTags
  }
}

module postgres 'br/public:avm/res/db-for-postgre-sql/flexible-server:0.16.2' = {
  name: 'postgres'
  params: {
    availabilityZone: -1
    name: postgresName
    skuName: postgresSkuName
    tier: postgresTier
    administratorLogin: postgresAdminLogin
    administratorLoginPassword: postgresAdminPassword
    backupRetentionDays: backupRetentionDays
    geoRedundantBackup: 'Disabled'
    delegatedSubnetResourceId: virtualNetwork.outputs.subnetResourceIds[0]
    privateDnsZoneArmResourceId: postgresPrivateDns.outputs.resourceId
    databases: [
      {
        name: 'jadwalin'
        charset: 'UTF8'
        collation: 'en_US.utf8'
      }
    ]
    tags: commonTags
  }
  dependsOn: [
    postgresPrivateDnsLink
  ]
}

module keyVault 'br/public:avm/res/key-vault/vault:0.15.0' = {
  name: 'keyVault'
  params: {
    name: keyVaultName
    location: location
    enableRbacAuthorization: true
    enablePurgeProtection: true
    tags: commonTags
  }
}

module databaseUrlSecret 'br/public:avm/res/key-vault/vault/secret:0.1.2' = {
  name: 'databaseUrlSecret'
  params: {
    keyVaultName: keyVault.outputs.name
    name: 'jadwalin-database-url'
    value: databaseConnectionString
    contentType: 'text/plain'
    enableTelemetry: false
  }
}

module functionPlan 'br/public:avm/res/web/serverfarm:0.7.1' = {
  name: 'functionPlan'
  params: {
    name: functionPlanName
    location: location
    skuName: 'FC1'
    reserved: true
    zoneRedundant: false
    tags: commonTags
  }
}

module staticWeb 'br/public:avm/res/web/static-site:0.9.6' = {
  name: 'staticWeb'
  params: {
    name: staticWebAppName
    location: location
    sku: 'Standard'
    linkedBackend: {
      resourceId: functionApp.id
      location: location
    }
    tags: commonTags
  }
}

// The AVM site module currently does not expose Flex Consumption's functionAppConfig.
// Use the latest site API for this setting while retaining the AVM module for the plan.
resource functionApp 'Microsoft.Web/sites@2024-11-01' = {
  name: functionAppName
  location: location
  kind: 'functionapp,linux'
  identity: {
    type: 'SystemAssigned'
  }
  properties: {
    serverFarmId: functionPlan.outputs.resourceId
    httpsOnly: true
    virtualNetworkSubnetId: virtualNetwork.outputs.subnetResourceIds[1]
    functionAppConfig: {
      deployment: {
        storage: {
          type: 'blobContainer'
          value: '${storage.outputs.primaryBlobEndpoint}function-deployment'
          authentication: {
            type: 'SystemAssignedIdentity'
          }
        }
      }
      runtime: {
        name: 'node'
        version: '20'
      }
      scaleAndConcurrency: {
        maximumInstanceCount: 20
        instanceMemoryMB: 2048
      }
    }
    siteConfig: {
      appSettings: [
        {
          name: 'AzureWebJobsStorage__accountName'
          value: storage.outputs.name
        }
        {
          name: 'AzureWebJobsStorage__credential'
          value: 'managedidentity'
        }
        {
          name: 'JADWALIN_STORAGE_ACCOUNT_NAME'
          value: storage.outputs.name
        }
        {
          name: 'FUNCTIONS_EXTENSION_VERSION'
          value: '~4'
        }
        {
          name: 'FUNCTIONS_WORKER_RUNTIME'
          value: 'node'
        }
        {
          name: 'APPLICATIONINSIGHTS_CONNECTION_STRING'
          value: appInsights.outputs.connectionString
        }
        {
          name: 'JADWALIN_DATABASE_URL'
          value: '@Microsoft.KeyVault(SecretUri=https://${keyVaultName}${environment().suffixes.keyvaultDns}/secrets/jadwalin-database-url)'
        }
        {
          name: 'JADWALIN_ALLOW_PAYMENT_SIMULATOR'
          value: 'false'
        }
        {
          name: 'NODE_ENV'
          value: isProduction ? 'production' : 'development'
        }
      ]
      ftpsState: 'Disabled'
      minTlsVersion: '1.2'
      http20Enabled: true
    }
  }
  dependsOn: [
    storageDeploymentContainer
    databaseUrlSecret
  ]
}

resource storageForRoles 'Microsoft.Storage/storageAccounts@2023-05-01' existing = {
  name: storage.outputs.name
}

resource keyVaultForRoles 'Microsoft.KeyVault/vaults@2024-11-01' existing = {
  name: keyVault.outputs.name
}

var storageBlobDataOwnerRoleId = 'b7e6dc6d-f1e8-4753-8033-0f276bb0955b'
var storageQueueDataContributorRoleId = '974c5e8b-45b9-4653-ba55-5f855dd0fb88'
var storageTableDataContributorRoleId = '0a9a7e1f-b9d0-4cc4-a60d-0319b160aaa3'
var keyVaultSecretsUserRoleId = '4633458b-17de-408a-b874-0445c86b69e6'

resource functionBlobDataRole 'Microsoft.Authorization/roleAssignments@2022-04-01' = {
  name: guid(storageForRoles.id, functionApp.identity.principalId, storageBlobDataOwnerRoleId)
  scope: storageForRoles
  properties: {
    principalId: functionApp.identity.principalId
    principalType: 'ServicePrincipal'
    roleDefinitionId: subscriptionResourceId('Microsoft.Authorization/roleDefinitions', storageBlobDataOwnerRoleId)
  }
}

resource functionQueueDataRole 'Microsoft.Authorization/roleAssignments@2022-04-01' = {
  name: guid(storageForRoles.id, functionApp.identity.principalId, storageQueueDataContributorRoleId)
  scope: storageForRoles
  properties: {
    principalId: functionApp.identity.principalId
    principalType: 'ServicePrincipal'
    roleDefinitionId: subscriptionResourceId('Microsoft.Authorization/roleDefinitions', storageQueueDataContributorRoleId)
  }
}

resource functionTableDataRole 'Microsoft.Authorization/roleAssignments@2022-04-01' = {
  name: guid(storageForRoles.id, functionApp.identity.principalId, storageTableDataContributorRoleId)
  scope: storageForRoles
  properties: {
    principalId: functionApp.identity.principalId
    principalType: 'ServicePrincipal'
    roleDefinitionId: subscriptionResourceId('Microsoft.Authorization/roleDefinitions', storageTableDataContributorRoleId)
  }
}

resource functionKeyVaultSecretsRole 'Microsoft.Authorization/roleAssignments@2022-04-01' = {
  name: guid(keyVaultForRoles.id, functionApp.identity.principalId, keyVaultSecretsUserRoleId)
  scope: keyVaultForRoles
  properties: {
    principalId: functionApp.identity.principalId
    principalType: 'ServicePrincipal'
    roleDefinitionId: subscriptionResourceId('Microsoft.Authorization/roleDefinitions', keyVaultSecretsUserRoleId)
  }
}

output functionAppName string = functionApp.name
output apiBaseUrl string = 'https://${staticWeb.outputs.defaultHostname}/api/v1'
output staticWebAppName string = staticWeb.outputs.name
output webUrl string = 'https://${staticWeb.outputs.defaultHostname}'
output postgresFqdn string = postgres.outputs.fqdn
output keyVaultName string = keyVault.outputs.name
output paymentSimulatorEnabled bool = false
