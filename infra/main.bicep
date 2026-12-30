// Everything the demo needs: one free Static Web App with a managed API.
// There is no storage, no database and no secret, because the demo has no private data.
@description('Name of the Static Web App.')
param name string = 'portfolio-tracker-demo'

@description('Region for the managed API. Static files are served globally.')
@allowed(['eastus2', 'centralus', 'westus2', 'westeurope', 'eastasia'])
param location string = 'eastus2'

resource site 'Microsoft.Web/staticSites@2023-12-01' = {
  name: name
  location: location
  sku: { name: 'Free', tier: 'Free' }
  properties: {
    allowConfigFileUpdates: true
    stagingEnvironmentPolicy: 'Disabled'
  }
}

output url string = 'https://${site.properties.defaultHostname}'
