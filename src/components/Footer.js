import React from 'react'
import { Button } from 'semantic-ui-react'

export default () => (
  <div className="popup-footer">
    <Button
      basic
      compact
      size="mini"
      content="How it works?"
      href="https://bandwidth-hero.com/"
      target="_blank"
      icon="home"
      title="How Bandwidth Hero works"
    />
    <Button
      basic
      compact
      size="mini"
      color="orange"
      href="https://paypal.me/ayastreb"
      target="_blank"
      content="Donate!"
      icon="heart outline"
      title="Donate to Bandwidth Hero"
    />
  </div>
)
