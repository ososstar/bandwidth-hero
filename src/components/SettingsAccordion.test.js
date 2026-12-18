import React from 'react'
import SettingsAccordion from './SettingsAccordion'
import renderer from 'react-test-renderer'

it('renders settings accordion correctly', () => {
  const tree = renderer.create(
    <SettingsAccordion
      siteRules={[]}
      convertBw={true}
      isWebpSupported={true}
      compressionLevel={40}
      relaxCsp={true}
    />
  ).toJSON()
  expect(tree).toMatchSnapshot()
})
