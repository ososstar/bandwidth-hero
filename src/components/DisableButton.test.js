import React from 'react'
import DisableButton from './DisableButton'
import renderer from 'react-test-renderer'

const siteRules = [
  { value: 'google.com', scope: 'host', added: 1000 },
  { value: 'example.com', scope: 'domain', added: 2000 }
]

it('renders disable button correctly for enabled site', () => {
  const tree = renderer
    .create(<DisableButton siteRules={[]} currentUrl="https://google.com/foo.png" />)
    .toJSON()
  expect(tree).toMatchSnapshot()
})

it('renders enable button correctly for host-matching rule', () => {
  const tree = renderer
    .create(
      <DisableButton siteRules={siteRules} currentUrl="https://google.com/foo.png" />
    )
    .toJSON()
  expect(tree).toMatchSnapshot()
})

it('renders enable button correctly for domain-matching rule', () => {
  const tree = renderer
    .create(
      <DisableButton siteRules={siteRules} currentUrl="https://sub.example.com/foo.png" />
    )
    .toJSON()
  expect(tree).toMatchSnapshot()
})

it('does not render on non-URL pages', () => {
  const tree = renderer
    .create(<DisableButton siteRules={[]} currentUrl="file:///foo.png" />)
    .toJSON()
  expect(tree).toBeNull()
})

it('does not render when hostname is missing', () => {
  const tree = renderer
    .create(<DisableButton siteRules={[]} currentUrl="https://" />)
    .toJSON()
  expect(tree).toBeNull()
})
